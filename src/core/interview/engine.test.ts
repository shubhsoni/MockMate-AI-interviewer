import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InterviewEngine, type EngineSnapshot } from './engine.ts';
import { textOf } from '../providers/types.ts';
import { MockProvider, MockStt, MockTts } from '../testUtils.ts';
import type { InterviewConfig } from '../../types.ts';

const config: InterviewConfig = {
  jobRole: 'Backend Engineer',
  jobDescription: 'Go microservices',
  customQuestions: ['Explain gRPC.'],
  mode: 'text',
  questionCount: 2,
};

const PLAN_JSON = JSON.stringify({
  questions: [
    { text: 'Warm-up: introduce yourself.', topic: 'intro', difficulty: 'easy', source: 'ai' },
    { text: 'Explain gRPC.', topic: 'networking', difficulty: 'medium', source: 'user' },
  ],
});

const next = (say: string, hint: string | null = null) =>
  JSON.stringify({ action: 'next', say, hint });
const followUp = (say: string, hint: string | null = null) =>
  JSON.stringify({ action: 'follow_up', say, hint });

function until(
  engine: InterviewEngine,
  pred: (s: EngineSnapshot) => boolean,
): Promise<EngineSnapshot> {
  return new Promise((resolve) => {
    const unsub = engine.subscribe((s) => {
      if (pred(s)) {
        queueMicrotask(unsub);
        resolve(s);
      }
    });
  });
}

test('generates a plan and enters review', async () => {
  const provider = new MockProvider();
  provider.responses = [PLAN_JSON];
  const engine = new InterviewEngine({ provider, model: 'm' });
  await engine.generatePlan(config);
  const s = engine.getSnapshot();
  assert.equal(s.phase, 'review_plan');
  assert.equal(s.plan.length, 2);
  assert.equal(s.plan[1].source, 'user');
  assert.equal(provider.requests[0].opts.json, true);
});

test('repairs invalid plan JSON with one retry', async () => {
  const provider = new MockProvider();
  provider.responses = ['sorry, here is prose', PLAN_JSON];
  const engine = new InterviewEngine({ provider, model: 'm' });
  await engine.generatePlan(config);
  assert.equal(engine.getSnapshot().phase, 'review_plan');
  assert.equal(provider.requests.length, 2);
  // repair request carries the bad output back to the model
  const repair = provider.requests[1].messages;
  assert.match(textOf(repair[repair.length - 2].content), /prose/);
});

test('fails to error state when plan is invalid twice', async () => {
  const provider = new MockProvider();
  provider.responses = ['bad', 'still bad'];
  const engine = new InterviewEngine({ provider, model: 'm' });
  await engine.generatePlan(config);
  assert.equal(engine.getSnapshot().phase, 'error');
});

test('runs a full text-mode interview: questions, hint, feedback', async () => {
  const provider = new MockProvider();
  provider.responses = [
    PLAN_JSON,
    next('Nice to meet you.', 'Add a concrete metric'),
    next('Thanks for your time today!'),
    '## Feedback\nSolid.',
  ];
  const engine = new InterviewEngine({ provider, model: 'm' });
  await engine.generatePlan(config);
  await engine.start();

  let s = engine.getSnapshot();
  assert.equal(s.phase, 'listening');
  assert.match(s.transcript[0].text, /introduce yourself/);

  engine.addAnswerText('I am Sam, I build Go services.');
  engine.finishAnswer();
  s = await until(engine, (x) => x.phase === 'listening' && x.transcript.length === 3);
  assert.equal(s.hint, 'Add a concrete metric');
  assert.match(s.transcript[2].text, /Nice to meet you\. Explain gRPC\./);
  assert.equal(s.currentIndex, 1);

  engine.addAnswerText('gRPC is RPC over HTTP/2 with protobuf.');
  engine.finishAnswer();
  s = await until(engine, (x) => x.phase === 'done');
  assert.equal(s.feedback, '## Feedback\nSolid.');
  const last = s.transcript[s.transcript.length - 1];
  assert.equal(last.role, 'interviewer');
  assert.match(last.text, /Thanks for your time/);
});

test('enforces the follow-up cap of 1 per question', async () => {
  const provider = new MockProvider();
  provider.responses = [
    JSON.stringify({ questions: [{ text: 'Only question?', source: 'ai' }] }),
    followUp('Can you go deeper?'),
    followUp('Even deeper?'), // model misbehaves; engine must move on (last q -> closing)
    'feedback text',
  ];
  const engine = new InterviewEngine({ provider, model: 'm', maxFollowUps: 1 });
  await engine.generatePlan({ ...config, customQuestions: [] });
  await engine.start();

  engine.addAnswerText('shallow answer');
  engine.finishAnswer();
  let s = await until(engine, (x) => x.phase === 'listening' && x.transcript.length === 3);
  assert.match(s.transcript[2].text, /deeper/);

  engine.addAnswerText('still shallow');
  engine.finishAnswer();
  s = await until(engine, (x) => x.phase === 'done');
  // second follow_up was ignored: closing pushed, feedback generated
  assert.equal(s.feedback, 'feedback text');
  // turn instruction told the model follow-ups were not allowed
  const lastTurnReq = provider.requests[2].messages;
  assert.match(textOf(lastTurnReq[lastTurnReq.length - 1].content), /must NOT ask a follow-up/);
});

test('silence timeout auto-finalizes a non-empty answer (audio mode)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const provider = new MockProvider();
  provider.responses = [
    JSON.stringify({ questions: [{ text: 'Q1?', source: 'ai' }, { text: 'Q2?', source: 'ai' }] }),
    next('Good.'),
  ];
  const stt = new MockStt();
  const tts = new MockTts();
  const engine = new InterviewEngine({
    provider,
    model: 'm',
    stt,
    tts,
    silenceTimeoutSec: 2.5,
  });
  await engine.generatePlan({ ...config, customQuestions: [] });
  await engine.start();
  assert.equal(stt.started, 1);
  assert.equal(tts.spoken.length, 1);

  // silence with an empty buffer must NOT advance
  t.mock.timers.tick(3000);
  assert.equal(engine.getSnapshot().phase, 'listening');

  stt.onUtterance?.('spoken answer part one');
  t.mock.timers.tick(2000); // not yet past the 2.5s window
  assert.equal(engine.getSnapshot().phase, 'listening');
  stt.onUtterance?.('part two'); // timer resets
  t.mock.timers.tick(2600);
  const s = await until(engine, (x) => x.transcript.some((e) => e.role === 'candidate'));
  assert.match(s.transcript[1].text, /part one part two/);
  assert.ok(stt.stopped >= 1);
});

test('endInterview early: pending answer is kept and feedback generated', async () => {
  const provider = new MockProvider();
  provider.responses = [PLAN_JSON, 'partial feedback'];
  const engine = new InterviewEngine({ provider, model: 'm' });
  await engine.generatePlan(config);
  await engine.start();
  engine.addAnswerText('half an answer');
  await engine.endInterview();
  const s = engine.getSnapshot();
  assert.equal(s.phase, 'done');
  assert.equal(s.feedback, 'partial feedback');
  assert.ok(s.transcript.some((e) => e.role === 'candidate' && /half an answer/.test(e.text)));
});

test('endInterview with no answers skips feedback', async () => {
  const provider = new MockProvider();
  provider.responses = [PLAN_JSON];
  const engine = new InterviewEngine({ provider, model: 'm' });
  await engine.generatePlan(config);
  await engine.start();
  await engine.endInterview();
  const s = engine.getSnapshot();
  assert.equal(s.phase, 'done');
  assert.equal(s.feedback, null);
  assert.equal(provider.requests.length, 1); // only the plan call
});

test('dispose aborts in-flight work without entering error state', async () => {
  const provider = new MockProvider();
  provider.hang = true;
  const engine = new InterviewEngine({ provider, model: 'm' });
  const p = engine.generatePlan(config);
  engine.dispose();
  await p;
  assert.notEqual(engine.getSnapshot().phase, 'error');
});
