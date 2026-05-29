export type StageStatusValue =
  | 'PENDING'
  | 'STARTED'
  | 'COLLECTED'
  | 'NEEDS_REVIEW_ATTENTION'
  | 'NEEDS_FIX'
  | 'REPLAN_REQUIRED'
  | 'READY_TO_MERGE'
  | 'MERGED'
  | 'ABORTED';

export type ReviewDecision = 'PASS' | 'NEEDS_FIX' | 'REPLAN' | 'ABORT';
export type ReviewLevel = 'light' | 'normal' | 'strict' | string;

export interface AdvisorConfig {
  baseBranch: string;
  worktreeRoot: string;
  testCommand: string;
  executorModelName: string;
  advisorModelName: string;
  maxDiffLines: number;
  maxChangedFiles: number;
}

export interface PlanStage {
  id: string;
  title: string;
  objective: string;
  allowedFiles: string[];
  forbiddenFiles: string[];
  checks: string[];
  reviewLevel: ReviewLevel;
  maxDiffLines: number;
  maxChangedFiles: number;
}

export interface AdvisorPlan {
  task: string;
  baseBranch: string;
  globalConstraints: string[];
  stages: PlanStage[];
}

export interface StageStatus {
  stageId: string;
  status: StageStatusValue;
  attempts: number;
  branch: string;
  worktreePath: string;
  lastDecision: ReviewDecision | null;
  changedFilesCount?: number;
  diffLinesCount?: number;
}

export interface BlockingIssue {
  severity: 'high' | 'medium' | 'low';
  file: string;
  issue: string;
  requiredFix: string;
}

export interface ReviewResult {
  decision: ReviewDecision;
  summary: string;
  blockingIssues: BlockingIssue[];
  nonBlockingSuggestions: string[];
  nextAction: string;
}

export interface ReviewPromptInput {
  planTask: string;
  stage: PlanStage;
  result: string;
  diff: string;
  testLog: string;
  changedFiles: string[];
  diffLines: number;
}
