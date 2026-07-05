import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFeedbackMessages,
  buildPlanMessages,
  buildTurnMessages,
} from './prompts.ts';
import { textOf } from '../providers/types.ts';
import type { InterviewConfig, PlanQuestion, TranscriptEntry } from '../../types.ts';

const config: InterviewConfig = {
  jobRole: 'Staff MLE',
  jobDescription: 'ML system design',
  customQuestions: ['Explain feature stores.'],
  mode: 'text',
  questionCount: 4,
};

const plan: PlanQuestion[] = [
  { id: 'q1', text: 'Intro?', source: 'ai' },
  { id: 'q2', text: 'Explain feature stores.', source: 'user' },
];

test('plan prompt includes custom questions verbatim and the count', () => {
  const msgs = buildPlanMessages(config);
  const user = textOf(msgs[1].content);
  assert.match(user, /Explain feature stores\./);
  assert.match(user, /EXACTLY 4 questions/);
  assert.match(user, /JSON/);
});

test('turn messages start with user after system and alternate roles', () => {
  const transcript: TranscriptEntry[] = [
    { id: 'e1', role: 'interviewer', text: 'Intro?', timestamp: 1 },
    { id: 'e2', role: 'candidate', text: 'I am a person.', timestamp: 2 },
  ];
  const msgs = buildTurnMessages(config, plan, transcript, [], {
    currentIndex: 0,
    total: 2,
    isLast: false,
    canFollowUp: true,
  });
  assert.deepEqual(
    msgs.map((m) => m.role),
    ['system', 'user', 'assistant', 'user'],
  );
});

test('turn instruction and frames attach only to the final candidate message', () => {
  const transcript: TranscriptEntry[] = [
    { id: 'e1', role: 'interviewer', text: 'Intro?', timestamp: 1 },
    { id: 'e2', role: 'candidate', text: 'First answer', timestamp: 2 },
    { id: 'e3', role: 'interviewer', text: 'Next?', timestamp: 3 },
    { id: 'e4', role: 'candidate', text: 'Second answer', timestamp: 4 },
  ];
  const frame = { type: 'image' as const, base64: 'AAA', mimeType: 'image/jpeg' };
  const msgs = buildTurnMessages(config, plan, transcript, [frame], {
    currentIndex: 1,
    total: 2,
    isLast: true,
    canFollowUp: false,
  });
  const mid = msgs[3]; // first candidate answer
  const last = msgs[msgs.length - 1];
  assert.equal(mid.content.length, 1);
  assert.ok(last.content.some((p) => p.type === 'image'));
  const lastText = textOf(last.content);
  assert.match(lastText, /LAST planned question/);
  assert.match(lastText, /must NOT ask a follow-up/);
  assert.match(lastText, /"action"/);
});

test('feedback prompt contains the transcript and report structure', () => {
  const transcript: TranscriptEntry[] = [
    { id: 'e1', role: 'interviewer', text: 'Intro?', timestamp: 1 },
    { id: 'e2', role: 'candidate', text: 'My unique answer XYZ', timestamp: 2 },
  ];
  const msgs = buildFeedbackMessages(config, transcript);
  const user = textOf(msgs[1].content);
  assert.match(user, /Candidate: My unique answer XYZ/);
  assert.match(user, /Executive Summary/);
  assert.match(user, /Insufficient data for feedback/);
});
