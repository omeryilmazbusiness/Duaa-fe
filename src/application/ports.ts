import type {
  AssistantModelOption,
  AssistantSaveInput,
  AssistantSettings,
  AssistantStatus,
  ChatReply,
  ChatRole,
  MeetingSummarizeInput,
  MeetingView,
  TranscribeView,
  TranslateInput,
  TranslateView,
} from "@/domain/assistant/types";
import type { CafeDefinition, CafeDefinitionSave } from "@/domain/cafe/definition";
import type { CafeCheckDraft, CafeChecklist } from "@/domain/cafe/checklist";
import type { POSDay, POSTicketDraft } from "@/domain/cafe/pos";
import type { PrepDay, PrepTicketDraft } from "@/domain/cafe/prep";
import type { StockAdjustDraft, StockDay, StockItemDraft } from "@/domain/cafe/stock";
import type { RecipeDraft, WasteDay, WasteTicketDraft } from "@/domain/cafe/waste";
import type { CafeHandover, CafeHandoverOpen } from "@/domain/cafe/handover";
import type { CafeIntake, CafeIntakeSave } from "@/domain/cafe/intake";
import type { CafeQRCode, CafeVoice, PublicQR, PublicQRSubmit, RecoveryAction } from "@/domain/cafe/qr";
import type { DashboardView } from "@/domain/dashboard/types";
import type { DocumentIngestInput, WorkspaceDocument } from "@/domain/docintake/types";
import type { ActCommand, BriefView, DecisionView } from "@/domain/executive";
import type { ApprovalAction, CashCloseView, SpendApproval } from "@/domain/finance/types";
import type {
  HotelPMSImportInput,
  HotelPMSView,
  HotelProfile,
  HotelProfileSave,
  OHIPConfigSave,
  OHIPConfigView,
} from "@/domain/hotel/pms";
import type { InboxComposeTranslate, InboxList, InboxMessage, InboxStatus } from "@/domain/inbox/types";
import type { PortfolioView } from "@/domain/portfolio/types";
import type { ReportAction, ReportKind, ReportView } from "@/domain/report/types";
import type { LoginResult, SessionPayload, WorkspaceOption } from "@/domain/session/types";
import type { MemberView, RoutineView, TaskView } from "@/domain/work/types";

/** Token persistence. Presentation depends on this port, not localStorage. */
export interface TokenStore {
  get(): string | null;
  set(token: string, expiresInSec?: number): void;
  clear(): void;
}

export interface AuthPort {
  loginEmail(email: string, password: string): Promise<LoginResult>;
  selectWorkspace(email: string, password: string, workspaceId: string): Promise<LoginResult>;
  loginEmployee(workspaceSlug: string, employeeNumber: string): Promise<LoginResult>;
  me(): Promise<SessionPayload>;
  listMyWorkspaces(): Promise<WorkspaceOption[]>;
  switchWorkspace(workspaceId: string): Promise<LoginResult>;
}

export interface StaffPort {
  listPersonnel(workspaceId: string): Promise<MemberView[]>;
  createPersonnel(
    workspaceId: string,
    input: {
      firstName: string;
      lastName: string;
      staffDepartment: string;
      employeeNumber?: string;
      email?: string;
      password?: string;
    },
  ): Promise<MemberView>;
  deactivate(workspaceId: string, membershipId: string): Promise<void>;
  listDepartmentManagers(workspaceId: string): Promise<MemberView[]>;
  createDepartmentManager(
    workspaceId: string,
    input: {
      firstName: string;
      lastName: string;
      email: string;
      password: string;
      staffDepartment: string;
    },
  ): Promise<MemberView>;
}

export interface WorkPort {
  listTasks(workspaceId: string): Promise<TaskView[]>;
  createTask(
    workspaceId: string,
    input: {
      title: string;
      description: string;
      assigneeUserId: string;
      scheduledStartAt: string;
      scheduledEndAt: string;
    },
  ): Promise<TaskView>;
  listRoutines(workspaceId: string): Promise<RoutineView[]>;
  createRoutine(
    workspaceId: string,
    input: {
      title: string;
      description: string;
      assigneeUserId: string;
      startTime: string;
      endTime: string;
    },
  ): Promise<RoutineView>;
  completeTask(workspaceId: string, taskId: string): Promise<TaskView>;
  portalTasks(workspaceId: string): Promise<TaskView[]>;
  completePortalTask(workspaceId: string, taskId: string): Promise<TaskView>;
}

export interface BriefPort {
  getBrief(workspaceId: string): Promise<BriefView>;
  actOnBrief(workspaceId: string, command: ActCommand): Promise<DecisionView>;
}

export interface ReportPort {
  listReports(workspaceId: string): Promise<ReportView[]>;
  submitReport(
    workspaceId: string,
    input: { kind: ReportKind; title: string; detail: string },
  ): Promise<ReportView>;
  actOnReport(
    workspaceId: string,
    reportId: string,
    input: { action: ReportAction; assigneeUserId?: string; title?: string },
  ): Promise<ReportView>;
}

export interface DashboardPort {
  getDashboard(workspaceId: string): Promise<DashboardView>;
}

export interface FinancePort {
  closeCash(
    workspaceId: string,
    input: { countedAmount: number; expectedAmount?: number; note?: string },
  ): Promise<CashCloseView>;
  submitApproval(
    workspaceId: string,
    input: { title: string; supplier: string; amount: number; evidence?: string },
  ): Promise<SpendApproval>;
  actOnApproval(
    workspaceId: string,
    approvalId: string,
    input: { action?: ApprovalAction; amount?: number },
  ): Promise<SpendApproval>;
  attachApprovalEvidence(workspaceId: string, approvalId: string, evidence: string): Promise<SpendApproval>;
}

export interface CafePort {
  getCafeDefinition(workspaceId: string): Promise<CafeDefinition>;
  saveCafeDefinition(workspaceId: string, input: CafeDefinitionSave): Promise<CafeDefinition>;
  listCafeQR(workspaceId: string): Promise<CafeQRCode[]>;
  issueCafeTable(workspaceId: string, tableNumber: string): Promise<CafeQRCode>;
  renameCafeTable(workspaceId: string, siteId: string, tableNumber: string): Promise<CafeQRCode>;
  rotateCafeQR(workspaceId: string, siteId: string): Promise<CafeQRCode>;
  listCafeVoices(workspaceId: string): Promise<CafeVoice[]>;
  actOnCafeVoice(
    workspaceId: string,
    voiceId: string,
    input: { action: RecoveryAction; assigneeUserId?: string; note?: string; amount?: number },
  ): Promise<CafeVoice>;
  resolvePublicQR(token: string): Promise<PublicQR>;
  submitPublicQR(token: string, input: PublicQRSubmit): Promise<CafeVoice>;
  getCafeIntake(workspaceId: string, date?: string): Promise<CafeIntake>;
  saveCafeIntake(workspaceId: string, input: CafeIntakeSave): Promise<CafeIntake>;
  getCafeHandover(workspaceId: string): Promise<CafeHandover>;
  openCafeHandover(workspaceId: string, input: CafeHandoverOpen): Promise<CafeHandover>;
  acceptCafeHandover(workspaceId: string, handoverId: string): Promise<CafeHandover>;
  getCafeChecklist(workspaceId: string, date?: string): Promise<CafeChecklist>;
  saveCafeChecklist(workspaceId: string, items: CafeCheckDraft[]): Promise<CafeChecklist>;
  toggleCafeChecklist(workspaceId: string, input: { businessDate?: string; itemId: string }): Promise<CafeChecklist>;
  getCafePOS(workspaceId: string, date?: string): Promise<POSDay>;
  recordCafePOS(workspaceId: string, input: POSTicketDraft): Promise<POSDay>;
  closeCafePOS(workspaceId: string, businessDate?: string): Promise<POSDay>;
  getCafePrep(workspaceId: string, date?: string): Promise<PrepDay>;
  recordCafePrep(workspaceId: string, input: PrepTicketDraft): Promise<PrepDay>;
  readyCafePrep(workspaceId: string, ticketId: string): Promise<PrepDay>;
  serveCafePrep(workspaceId: string, ticketId: string): Promise<PrepDay>;
  getCafeWaste(workspaceId: string, date?: string): Promise<WasteDay>;
  recordCafeWaste(workspaceId: string, input: WasteTicketDraft): Promise<WasteDay>;
  saveCafeRecipes(workspaceId: string, recipes: RecipeDraft[]): Promise<WasteDay>;
  getCafeStock(workspaceId: string, date?: string): Promise<StockDay>;
  saveCafeStockCatalog(workspaceId: string, items: StockItemDraft[]): Promise<StockDay>;
  recordCafeStockAdjustment(workspaceId: string, input: StockAdjustDraft): Promise<StockDay>;
}

export interface AssistantPort {
  getAssistantStatus(workspaceId: string): Promise<AssistantStatus>;
  getAssistantSettings(workspaceId: string): Promise<AssistantSettings>;
  listAssistantModels(workspaceId: string): Promise<AssistantModelOption[]>;
  saveAssistantSettings(workspaceId: string, input: AssistantSaveInput): Promise<AssistantSettings>;
  removeAssistant(workspaceId: string): Promise<void>;
  chatWithAssistant(
    workspaceId: string,
    input: { messages: { role: ChatRole; content: string }[]; locale: string; voice?: boolean },
  ): Promise<ChatReply>;
  translateWithAssistant(workspaceId: string, input: TranslateInput): Promise<TranslateView>;
  listMeetings(workspaceId: string): Promise<MeetingView[]>;
  summarizeMeeting(workspaceId: string, input: MeetingSummarizeInput): Promise<MeetingView>;
  transcribeAudio(workspaceId: string, formData: FormData): Promise<TranscribeView>;
  speakAudio(workspaceId: string, input: { text: string; language: string }): Promise<Blob | null>;
}

export interface PortfolioPort {
  getPortfolio(date?: string): Promise<PortfolioView>;
  getHotelPMS(workspaceId: string, date?: string): Promise<HotelPMSView>;
  getInboxStatus(workspaceId: string): Promise<InboxStatus>;
  listInbox(workspaceId: string, folder?: string): Promise<InboxList>;
  syncInbox(workspaceId: string): Promise<InboxList>;
  getInboxMessage(workspaceId: string, messageId: string): Promise<InboxMessage>;
  flagInboxMessage(workspaceId: string, messageId: string, flagged: boolean): Promise<InboxMessage>;
  moveInboxMessage(workspaceId: string, messageId: string, folder: string): Promise<InboxMessage>;
  setInboxMessageRead(workspaceId: string, messageId: string, read: boolean): Promise<InboxMessage>;
  deleteInboxMessage(workspaceId: string, messageId: string): Promise<void>;
  saveInboxDraft(workspaceId: string, input: { to: string[]; subject: string; body: string }): Promise<InboxMessage>;
  enrichInboxMessage(workspaceId: string, messageId: string): Promise<InboxMessage>;
  saveGmailApp(workspaceId: string, input: { clientId: string; clientSecret: string }): Promise<InboxStatus>;
  startGmailConnect(workspaceId: string): Promise<{ authUrl: string }>;
  connectInboxDemo(workspaceId: string): Promise<InboxStatus>;
  disconnectInbox(workspaceId: string): Promise<void>;
  translateInboxCompose(workspaceId: string, text: string, targetLang: "en" | "tr"): Promise<InboxComposeTranslate>;
  sendInboxMail(workspaceId: string, input: { to: string[]; subject: string; body: string }): Promise<void>;
  saveHotelOHIP(workspaceId: string, input: OHIPConfigSave): Promise<OHIPConfigView>;
  syncHotelOHIP(workspaceId: string, businessDate?: string): Promise<HotelPMSView>;
  importHotelPMS(workspaceId: string, input: HotelPMSImportInput): Promise<HotelPMSView>;
  saveHotelProfile(workspaceId: string, input: HotelProfileSave): Promise<HotelProfile>;
  listWorkspaceDocs(workspaceId: string): Promise<WorkspaceDocument[]>;
  ingestWorkspaceDoc(workspaceId: string, input: DocumentIngestInput | FormData): Promise<WorkspaceDocument>;
}

export interface KernelApi
  extends AuthPort,
    StaffPort,
    WorkPort,
    BriefPort,
    ReportPort,
    DashboardPort,
    FinancePort,
    AssistantPort,
    CafePort,
    PortfolioPort {}
