export type InterviewMode = 'text' | 'audio' | 'video';

export interface InterviewConfig {
  jobRole: string;
  jobDescription: string;
  customQuestions?: string[];
  mode: InterviewMode;
  questionCount: number;
}

export interface Template {
  id: string;
  name: string;
  jobRole: string;
  jobDescription: string;
  questions: string[];
}

export interface PlanQuestion {
  id: string;
  text: string;
  topic?: string;
  difficulty?: string;
  source: 'ai' | 'user';
}

export interface TranscriptEntry {
  id: string;
  role: 'interviewer' | 'candidate';
  text: string;
  timestamp: number;
}

export interface AnswerMetrics {
  words: number;
  durationSec: number;
  wpm: number;
  fillers: number;
}
