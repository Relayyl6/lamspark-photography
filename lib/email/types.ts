export interface EstimateLineItem {
  label: string;
  amount: number;
  category?: string;
}

export interface StudioBusinessInfo {
  name: string;
  shortName: string;
  ownerName: string;
  location: string;
  shortLocation: string;
  phone: string;
  displayPhone: string;
  whatsappUrl: string;
  email: string;
  socialHandle: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  terms: string;
}

export interface BookingEmailContext {
  enquiryId: string;
  referenceCode: string;
  sessionType: string;
  sessionTitle: string;
  stage: string;
  bookingStatus: string;
  shootStart: string | null;
  shootEnd: string | null;
  shootDateFormatted: string | null;
  shootTimeSlot: string | null;
  rescheduleCount: number;
  locationType: string;
  locationDetail: string;
  holdExpiresAt: string | null;
  closedReason: string | null;
  purposeText: string | null;
  feelingText: string | null;
  createdAt: string;
  business: StudioBusinessInfo;
  client: {
    id: string;
    name: string;
    email: string | null;
    whatsapp: string;
  };
  answers: Record<string, any>;
  estimate: {
    total: number;
    depositPercent: number;
    depositAmount: number;
    balanceAmount: number;
    lineItems: EstimateLineItem[];
  };
  payment: {
    id: string | null;
    status: string | null;
    amountExpected: number;
    amountRecorded: number;
    bankReference: string | null;
    recordedBy: string | null;
    recordedAt: string | null;
  };
}

export type EmailPipelineEvent =
  | "hold_started"
  | "hold_ended"
  | "agreed_to_price"
  | "deposit_reported"
  | "deposit_confirmed"
  | "session_complete"
  | "rescheduled"
  | "cancelled"
  | "stage_updated"
  | "receipt_issued";
