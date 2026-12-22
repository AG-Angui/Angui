import { apiBlobRequest, apiRequest } from "./client";

export interface LearningResource {
  id: string;
  title: string;
  summary: string;
  content: string;
  resource_type: "team_intro" | "manual" | "prevention" | "case_study";
  tags: string[];
  category?: LearningCategory | null;
  source_name: string;
  source_url: string | null;
  previous_version_id?: string | null;
  version: number;
  effective_at: string;
}
export interface LearningCategory {
  id: string;
  name: string;
  status: "pending" | "enabled" | "rejected" | "disabled" | "assigned";
}
export interface ManagedLearningCategory extends LearningCategory {
  submitted_by_user_id: string;
  reviewed_by_user_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface LearningQuestionOption {
  id: string;
  text: string;
}
export interface LearningQuestion {
  id: string;
  prompt: string;
  question_type: "single_choice";
  difficulty: "basic" | "intermediate" | "advanced";
  tags: string[];
  options: LearningQuestionOption[];
  definition: { options: LearningQuestionOption[] };
  source_resource_id: string;
  previous_version_id?: string | null;
  version: number;
}
export interface LearningAnswer {
  question_id: string;
  is_correct: boolean;
  score: number;
  max_score: number;
  explanation: string;
  source: { resource_id: string; title: string; version: number };
}
export interface LearningAnswerHistory {
  id: string;
  question_id: string;
  selected_option_id: string;
  is_correct: boolean;
  score: number;
  max_score: number;
  question_version: number;
  question_snapshot: {
    prompt?: string;
    explanation?: string;
    version?: number;
  } | null;
  created_at: string;
}
export interface LearningProgress {
  answered_questions: number;
  total_answers: number;
  correct_answers: number;
  accuracy: number;
  latest_answered_at: string | null;
}
export interface KnowledgeImage {
  id: string;
  storage_path: string;
  mime_type: string;
  width: number | null;
  height: number | null;
  metadata: Record<string, unknown>;
}
export interface LearningSource {
  knowledge_item_id: string;
  title: string;
  version: number;
  score: number;
  images: KnowledgeImage[];
}
export interface KnowledgeAnswer {
  answer: string;
  certainty: "source_backed" | "rule_based" | "insufficient_sources";
  sources: LearningSource[];
  human_review_notice: string;
}
export type LearningLifecycleState =
  | "submitted"
  | "deidentified"
  | "reviewed"
  | "published"
  | "withdrawn"
  | "unmanaged";
export interface LearningContentReviewEvent {
  event_type: string;
  actor_user_id: string;
  reason: string;
  created_at: string;
}
export interface LearningContentLifecycle {
  submitted_by_user_id: string;
  deidentified_by_user_id: string | null;
  reviewed_by_user_id: string | null;
  published_by_user_id: string | null;
  withdrawn_by_user_id: string | null;
  state: LearningLifecycleState;
  permitted_use: "training" | "public_information";
  events: LearningContentReviewEvent[];
}
export interface ManagedLearningResource extends LearningResource {
  lifecycle: LearningContentLifecycle;
}
export interface ManagedLearningQuestion extends LearningQuestion {
  answer_key: { correct_option_id: string };
  lifecycle: LearningContentLifecycle;
}
export interface CreateLearningResourceInput {
  title: string;
  summary: string;
  content: string;
  resource_type: LearningResource["resource_type"];
  tags: string[];
  category_id?: string | null;
  source_name: string;
  source_url: string | null;
  visibility: "public" | "authenticated" | "volunteer" | "learner";
  effective_at: string;
  permitted_use: "training" | "public_information";
  submission_reason: string;
  previous_version_id?: string | null;
}
export interface CreateLearningQuestionInput {
  source_resource_id: string;
  prompt: string;
  question_type: LearningQuestion["question_type"];
  difficulty: LearningQuestion["difficulty"];
  tags: string[];
  options: LearningQuestionOption[];
  correct_option_id: string;
  supplemental_resource_ids?: string[];
  explanation: string;
  visibility: "authenticated" | "volunteer" | "learner";
  effective_at: string;
  permitted_use: "training";
  submission_reason: string;
  previous_version_id?: string | null;
}

export const listLearningResources = (
  token: string,
  filters: { category_id?: string; tag?: string } = {},
) => {
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => Boolean(value)) as [
      string,
      string,
    ][],
  );
  const suffix = query.size ? `?${query}` : "";
  return apiRequest<LearningResource[]>(
    `/learning/resources${suffix}`,
    {},
    token,
  );
};
export const listLearningCategories = (token: string) =>
  apiRequest<LearningCategory[]>("/learning/categories", {}, token);
export const submitLearningCategoryProposal = (
  token: string,
  name: string,
  submission_reason: string,
) =>
  apiRequest<LearningCategory>(
    "/learning/categories/proposals",
    { method: "POST", body: JSON.stringify({ name, submission_reason }) },
    token,
  );
export const submitLearningResourceDraft = (
  token: string,
  input: CreateLearningResourceInput,
) =>
  apiRequest<ManagedLearningResource>(
    "/learning/resources/drafts",
    { method: "POST", body: JSON.stringify(input) },
    token,
  );
export const getPublicPreventionCard = () =>
  apiRequest<LearningResource>("/learning/public/prevention-card");
export const listLearningQuestions = (token: string) =>
  apiRequest<LearningQuestion[]>("/learning/questions", {}, token);
export const listLearningAnswers = (token: string) =>
  apiRequest<LearningAnswerHistory[]>("/learning/answers", {}, token);
export const listWrongLearningAnswers = (token: string) =>
  apiRequest<LearningAnswerHistory[]>("/learning/wrong-answers", {}, token);
export const getLearningProgress = (token: string) =>
  apiRequest<LearningProgress>("/learning/progress", {}, token);
export const submitLearningAnswer = (
  token: string,
  questionId: string,
  selectedOptionId: string,
) =>
  apiRequest<LearningAnswer>(
    `/learning/questions/${questionId}/answers`,
    {
      method: "POST",
      body: JSON.stringify({
        answer_payload: { selected_option_id: selectedOptionId },
      }),
    },
    token,
  );
export const askKnowledge = (
  token: string,
  question: string,
  filters: { category?: string; tag?: string } = {},
) =>
  apiRequest<KnowledgeAnswer>(
    "/knowledge-bases/learning-materials/chat",
    { method: "POST", body: JSON.stringify({ query: question, ...filters }) },
    token,
  );
export const listManagedLearningResources = (token: string) =>
  apiRequest<ManagedLearningResource[]>("/admin/learning/resources", {}, token);
export const listManagedLearningCategories = (token: string) =>
  apiRequest<ManagedLearningCategory[]>(
    "/admin/learning/categories",
    {},
    token,
  );
export const transitionManagedLearningCategory = (
  token: string,
  categoryId: string,
  action: "enable" | "reject" | "disable",
  reason: string,
) =>
  apiRequest<LearningCategory>(
    `/admin/learning/categories/${categoryId}/${action}`,
    { method: "POST", body: JSON.stringify({ reason }) },
    token,
  );
export const listManagedLearningQuestions = (token: string) =>
  apiRequest<ManagedLearningQuestion[]>("/admin/learning/questions", {}, token);
export const createManagedLearningResource = (
  token: string,
  input: CreateLearningResourceInput,
) =>
  apiRequest<ManagedLearningResource>(
    "/admin/learning/resources",
    { method: "POST", body: JSON.stringify(input) },
    token,
  );
export const createManagedLearningQuestion = (
  token: string,
  input: CreateLearningQuestionInput,
) =>
  apiRequest<ManagedLearningQuestion>(
    "/admin/learning/questions",
    { method: "POST", body: JSON.stringify(input) },
    token,
  );
export const transitionManagedLearningResource = (
  token: string,
  resourceId: string,
  action: "deidentify" | "review" | "publish" | "withdraw",
  reason: string,
) =>
  apiRequest<ManagedLearningResource>(
    `/admin/learning/resources/${resourceId}/${action}`,
    { method: "POST", body: JSON.stringify({ reason }) },
    token,
  );

export interface KnowledgeBase {
  id: string;
  name: string;
  description: string;
  visibility: string;
  status: string;
  created_at: string;
  updated_at: string;
}
export interface KnowledgeTerm {
  parent_id: string | null;
  description: string;
  id: string;
  knowledge_base_id: string;
  kind: "category" | "tag";
  name: string;
  status: "active" | "archived";
  created_by_user_id: string;
  created_at: string;
  updated_at: string;
}
export interface KnowledgeImportRow {
  raw_data?: string[];
  id: string;
  row_number: number;
  status: string;
  error_message: string | null;
  normalized_data: Record<string, unknown>;
  knowledge_item_id: string | null;
}
export interface KnowledgeImportBatch {
  source_metadata: Record<string, unknown>;
  id: string;
  knowledge_base_id: string;
  file_name: string;
  status: string;
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  rows: KnowledgeImportRow[];
  confirmed_at: string | null;
}
export interface KnowledgeAttachment {
  id: string;
  file_name: string;
  storage_path: string;
  mime_type: string;
  byte_size: number;
  created_at: string;
}
export interface KnowledgeItem {
  category_id: string | null;
  external_id?: string;
  metadata?: Record<string, unknown>;
  knowledge_item_id: string;
  title: string;
  summary: string;
  content: string;
  category: string;
  keywords: string[];
  score: number;
  knowledge_base_id: string;
  version: number;
  source_name: string;
  source_url: string | null;
  images: KnowledgeImage[];
  attachments?: KnowledgeAttachment[];
  status: string;
}
export interface KnowledgeSearchResult extends KnowledgeItem {
  matched_fields: string[];
  attachments: KnowledgeAttachment[];
}
export interface KnowledgeBaseOverview {
  id: string;
  name: string;
  status: string;
  visibility: string;
  total_items: number;
  draft_items: number;
  reviewed_items: number;
  published_items: number;
  withdrawn_items: number;
  image_count: number;
}
export interface KnowledgeOverview {
  total_bases: number;
  enabled_bases: number;
  total_items: number;
  draft_items: number;
  reviewed_items: number;
  published_items: number;
  withdrawn_items: number;
  image_count: number;
  bases: KnowledgeBaseOverview[];
}
export const listKnowledgeBases = (token: string) =>
  apiRequest<KnowledgeBase[]>("/admin/knowledge-bases", {}, token);
export const createKnowledgeBase = (
  token: string,
  input: { name: string; description: string; visibility: string },
) =>
  apiRequest<KnowledgeBase>(
    "/admin/knowledge-bases",
    { method: "POST", body: JSON.stringify(input) },
    token,
  );
export const previewKnowledgeImport = (
  token: string,
  baseId: string,
  file: File,
  sourceMetadata?: Record<string, unknown>,
) => {
  const form = new FormData();
  form.append("file", file);
  if (sourceMetadata)
    form.append("source_metadata", JSON.stringify(sourceMetadata));
  return apiRequest<KnowledgeImportBatch>(
    `/admin/knowledge-bases/${baseId}/imports/preview`,
    { method: "POST", body: form },
    token,
  );
};
export const getKnowledgeImport = (token: string, batchId: string) =>
  apiRequest<KnowledgeImportBatch>(
    `/admin/knowledge-imports/${batchId}`,
    {},
    token,
  );
export const confirmKnowledgeImport = (token: string, batchId: string) =>
  apiRequest<KnowledgeImportBatch>(
    `/admin/knowledge-imports/${batchId}/confirm`,
    { method: "POST" },
    token,
  );
export const cancelKnowledgeImport = (token: string, batchId: string) =>
  apiRequest<KnowledgeImportBatch>(
    `/admin/knowledge-imports/${batchId}/cancel`,
    { method: "POST" },
    token,
  );
export const listKnowledgeItems = (token: string, baseId: string) =>
  apiRequest<KnowledgeItem[]>(
    `/admin/knowledge-bases/${baseId}/items`,
    {},
    token,
  );
export interface KnowledgeItemPage {
  items: KnowledgeItem[];
  total: number;
  page: number;
  page_size: number;
}
export const listKnowledgeItemsPage = (
  token: string,
  baseId: string,
  page: number,
  pageSize: number,
) =>
  apiRequest<KnowledgeItemPage>(
    `/admin/knowledge-bases/${baseId}/items/page?page=${page}&page_size=${pageSize}`,
    {},
    token,
  );
export const listKnowledgeTerms = (token: string, baseId: string) =>
  apiRequest<KnowledgeTerm[]>(
    `/admin/knowledge-bases/${baseId}/terms`,
    {},
    token,
  );
export const createKnowledgeTerm = (
  token: string,
  baseId: string,
  input: {
    kind: "category" | "tag";
    name: string;
    parent_id?: string | null;
    description?: string;
  },
) =>
  apiRequest<KnowledgeTerm>(
    `/admin/knowledge-bases/${baseId}/terms`,
    { method: "POST", body: JSON.stringify(input) },
    token,
  );
export const disableKnowledgeTerm = (
  token: string,
  termId: string,
  reason: string,
) =>
  apiRequest<KnowledgeTerm>(
    `/admin/knowledge-terms/${termId}/disable`,
    { method: "POST", body: JSON.stringify({ reason }) },
    token,
  );
export const previewKnowledgeItemForLearner = (token: string, itemId: string) =>
  apiRequest<KnowledgeSearchResult>(
    `/admin/knowledge-items/${itemId}/learner-preview`,
    {},
    token,
  );
export const getKnowledgeOverview = (token: string, baseId: string) =>
  apiRequest<KnowledgeOverview>(
    `/admin/knowledge-bases/${baseId}/overview`,
    {},
    token,
  );
export const uploadKnowledgeImage = (
  token: string,
  itemId: string,
  file: File,
) => {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<KnowledgeImage>(
    `/admin/knowledge-items/${itemId}/images`,
    { method: "POST", body: form },
    token,
  );
};
export const downloadKnowledgeImage = (
  token: string,
  itemId: string,
  imageId: string,
  options: RequestInit = {},
) =>
  apiBlobRequest(
    `/admin/knowledge-items/${itemId}/images/${imageId}`,
    options,
    token,
  );
export const uploadKnowledgeAttachment = (
  token: string,
  itemId: string,
  file: File,
) => {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<KnowledgeAttachment>(
    `/admin/knowledge-items/${itemId}/attachments`,
    { method: "POST", body: form },
    token,
  );
};
export const downloadKnowledgeAttachment = (
  token: string,
  itemId: string,
  attachmentId: string,
  options: RequestInit = {},
) =>
  apiBlobRequest(
    `/admin/knowledge-items/${itemId}/attachments/${attachmentId}`,
    options,
    token,
  );
export const createKnowledgeItem = (
  token: string,
  baseId: string,
  input: {
    external_id?: string | null;
    metadata?: Record<string, unknown>;
    title: string;
    summary: string;
    content: string;
    category: string;
    category_id: string | null;
    keywords: string[];
    source_name: string;
    source_url: string | null;
    visibility: string;
    previous_version_id?: string | null;
    images: {
      storage_path: string;
      mime_type: string;
      width: number | null;
      height: number | null;
      metadata: Record<string, unknown>;
    }[];
  },
) =>
  apiRequest<KnowledgeItem>(
    `/admin/knowledge-bases/${baseId}/items`,
    { method: "POST", body: JSON.stringify(input) },
    token,
  );
export const updateKnowledgeItem = (
  token: string,
  itemId: string,
  input: {
    external_id?: string | null;
    metadata?: Record<string, unknown>;
    title?: string;
    summary?: string;
    content?: string;
    category?: string;
    category_id?: string | null;
    keywords?: string[];
    source_name?: string;
    source_url?: string | null;
    visibility?: string;
  },
) =>
  apiRequest<KnowledgeItem>(
    `/admin/knowledge-items/${itemId}`,
    { method: "PATCH", body: JSON.stringify(input) },
    token,
  );
export const transitionKnowledgeItem = (
  token: string,
  itemId: string,
  action: "deidentify" | "review" | "publish" | "withdraw",
  reason: string,
) =>
  apiRequest<KnowledgeItem>(
    `/admin/knowledge-items/${itemId}/${action}`,
    { method: "POST", body: JSON.stringify({ reason }) },
    token,
  );
// This endpoint reads knowledge_items, NOT legacy learning_resources.
export const getLearningKnowledge = (token: string, itemId: string) =>
  apiRequest<KnowledgeSearchResult>(
    `/learning/resources/${encodeURIComponent(itemId)}`,
    {},
    token,
  );

export const searchLearningKnowledge = (
  token: string,
  filters: { query?: string; category_id?: string; tag?: string } = {},
) => {
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => Boolean(value)) as [
      string,
      string,
    ][],
  );
  return apiRequest<{ results: KnowledgeSearchResult[] }>(
    `/learning/resources/search${query.size ? `?${query}` : ""}`,
    {},
    token,
  );
};
export const transitionManagedLearningQuestion = (
  token: string,
  questionId: string,
  action: "deidentify" | "review" | "publish" | "withdraw",
  reason: string,
) =>
  apiRequest<ManagedLearningQuestion>(
    `/admin/learning/questions/${questionId}/${action}`,
    { method: "POST", body: JSON.stringify({ reason }) },
    token,
  );
