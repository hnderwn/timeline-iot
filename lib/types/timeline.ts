import type { AccessRole } from "@/lib/auth/permissions";
import type {
  PriorityValue,
  WorkPackageStatusValue,
  WorkPackageTypeValue,
} from "@/lib/validation/work-package";

export interface TeamMemberSummary {
  id: string;
  name: string;
  email: string;
  role: AccessRole;
}

export interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  _count?: {
    workPackages: number;
  };
}

export interface WorkPackageRowItem {
  id: string;
  projectId: string;
  parentId: string | null;
  type: WorkPackageTypeValue;
  subject: string;
  description: string | null;
  status: WorkPackageStatusValue;
  priority: PriorityValue;
  assigneeId: string | null;
  assignee: TeamMemberSummary | null;
  authorId: string;
  author: { id: string; name: string };
  startDate: string | null;
  dueDate: string | null;
  progress: number;
  position: number;
  _count?: {
    comments: number;
  };
}

export interface WorkPackageRelationItem {
  id: string;
  predecessorId: string;
  successorId: string;
  type: "FINISH_TO_START";
  lagDays: number;
}

export interface WorkPackageCommentItem {
  id: string;
  workPackageId: string;
  authorId: string;
  author: {
    id: string;
    name: string;
    role: AccessRole;
  };
  content: string;
  createdAt: string;
}

export interface WorkPackageActivityItem {
  id: string;
  workPackageId: string;
  userId: string;
  user: {
    id: string;
    name: string;
  };
  action: string;
  changesJson: Record<string, { from: string | number | null; to: string | number | null }> | null;
  createdAt: string;
}

export interface WorkPackageDetail extends WorkPackageRowItem {
  parent: { id: string; subject: string; type: WorkPackageTypeValue } | null;
  children: Array<{
    id: string;
    subject: string;
    type: WorkPackageTypeValue;
    status: WorkPackageStatusValue;
    progress: number;
  }>;
  predecessors: Array<{
    id: string;
    lagDays: number;
    predecessor: {
      id: string;
      subject: string;
      type: WorkPackageTypeValue;
      startDate: string | null;
      dueDate: string | null;
    };
  }>;
  successors: Array<{
    id: string;
    lagDays: number;
    successor: {
      id: string;
      subject: string;
      type: WorkPackageTypeValue;
      startDate: string | null;
      dueDate: string | null;
    };
  }>;
  comments: WorkPackageCommentItem[];
  activities: WorkPackageActivityItem[];
}

export const STATUS_LABELS: Record<WorkPackageStatusValue, string> = {
  NEW: "New",
  IN_PROGRESS: "In Progress",
  IN_REVIEW: "In Review",
  DONE: "Done",
  BLOCKED: "Blocked",
};

export const STATUS_BADGE_CLASSES: Record<WorkPackageStatusValue, string> = {
  NEW: "bg-slate-100 text-slate-700 border-slate-200",
  IN_PROGRESS: "bg-blue-50 text-blue-700 border-blue-200",
  IN_REVIEW: "bg-amber-50 text-amber-700 border-amber-200",
  DONE: "bg-emerald-50 text-emerald-700 border-emerald-200",
  BLOCKED: "bg-rose-50 text-rose-700 border-rose-200",
};

export const TYPE_LABELS: Record<WorkPackageTypeValue, string> = {
  PHASE: "Summary Task",
  TASK: "Task",
  MILESTONE: "Milestone",
  BUG: "Issue",
};

export const TYPE_SHORT_BADGES: Record<WorkPackageTypeValue, string> = {
  PHASE: "SUMM",
  TASK: "TASK",
  MILESTONE: "MS",
  BUG: "ISSUE",
};

export const TYPE_BADGE_CLASSES: Record<WorkPackageTypeValue, string> = {
  PHASE: "bg-slate-800 text-white border-slate-900",
  TASK: "bg-sky-50 text-sky-700 border-sky-200",
  MILESTONE: "bg-amber-100 text-amber-800 border-amber-300",
  BUG: "bg-red-50 text-red-700 border-red-200",
};

export const PRIORITY_LABELS: Record<PriorityValue, string> = {
  LOW: "Low",
  NORMAL: "Normal",
  HIGH: "High",
  URGENT: "Urgent",
};

export const ROLE_LABELS: Record<AccessRole, string> = {
  ADMIN: "Admin",
  MEMBER: "Member (Edit & Comment)",
  VIEWER: "Viewer (Read-Only)",
};
