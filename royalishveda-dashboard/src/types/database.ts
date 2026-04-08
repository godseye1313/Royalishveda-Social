export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type AgentName = "scout" | "priya" | "dispatch" | "nadia" | "karma";
export type AgentStatus = "idle" | "running" | "ok" | "error" | "warn";
export type ApprovalStatus = "pending" | "approved" | "rejected" | "auto_approved";
export type Platform = "instagram" | "tiktok" | "pinterest";
export type PostStatus = "scheduled" | "posted" | "failed";

export interface Database {
  public: {
    Tables: {
      approval_queue: {
        Row: {
          id: string;
          asset_id: string | null;
          brief_id: string | null;
          platform: Platform;
          caption: string | null;
          media_url: string | null;
          status: ApprovalStatus;
          reviewer_email: string | null;
          reviewed_at: string | null;
          slack_message_ts: string | null;
          created_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["approval_queue"]["Row"], "id" | "created_at">;
        Update: Partial<Database["public"]["Tables"]["approval_queue"]["Insert"]>;
      };
      content_briefs: {
        Row: {
          id: string;
          created_at: string;
          trend_summary: string;
          platform: Platform;
          keywords: string[] | null;
          competitor_insights: Json | null;
          status: string;
        };
        Insert: Omit<Database["public"]["Tables"]["content_briefs"]["Row"], "id" | "created_at">;
        Update: Partial<Database["public"]["Tables"]["content_briefs"]["Insert"]>;
      };
      assets: {
        Row: {
          id: string;
          brief_id: string | null;
          asset_type: string;
          fal_request_id: string | null;
          storage_url: string | null;
          platform: Platform;
          file_size_mb: number | null;
          approval_status: ApprovalStatus;
          reflection_scores: Json | null;
          created_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["assets"]["Row"], "id" | "created_at">;
        Update: Partial<Database["public"]["Tables"]["assets"]["Insert"]>;
      };
      performance_log: {
        Row: {
          id: string;
          post_id: string;
          platform: Platform;
          asset_id: string | null;
          likes: number;
          comments: number;
          shares: number;
          saves: number;
          reach: number;
          engagement_rate: number | null;
          recorded_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["performance_log"]["Row"], "id">;
        Update: Partial<Database["public"]["Tables"]["performance_log"]["Insert"]>;
      };
      agent_events: {
        Row: {
          id: string;
          agent_name: AgentName;
          event_type: string;
          payload: Json | null;
          created_at: string;
        };
        Insert: Omit<Database["public"]["Tables"]["agent_events"]["Row"], "id" | "created_at">;
        Update: Partial<Database["public"]["Tables"]["agent_events"]["Insert"]>;
      };
    };
  };
}
