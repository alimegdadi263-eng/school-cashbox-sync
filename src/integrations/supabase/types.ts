export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      directorate_school_directory: { Row: { directorate_code: string; list_order: number; name: string; national_number: string | null }; Insert: never; Update: never; Relationships: [] }
      directorate_staff: { Row: { user_id: string; directorate_code: string; duty: "head" | "custody" | "supplies" | "records" }; Insert: never; Update: never; Relationships: [] }
      directorate_materials: { Row: { id: string; directorate_code: string; desk: "custody" | "supplies"; register: "furniture" | "seals" | "consumables" | "nutrition" | "licenses"; page_no: number; name: string; unit: string }; Insert: never; Update: never; Relationships: [] }
      directorate_movements: { Row: { id: string; material_id: string; direction: "receive" | "issue" | "dispose"; posted_on: string; reference: string; party: string; quantity: number; serial_from: number | null; serial_to: number | null; signed_by: string | null; recorded_at: string; revision_at: string | null; school_code: string | null; parent_id: string | null; created_by: string | null }; Insert: never; Update: never; Relationships: [] }
      school_section_access: {
        Row: { user_id: string; sections: string[] }
        Insert: { user_id: string; sections?: string[] }
        Update: { sections?: string[] }
        Relationships: []
      }
      inventory_members: {
        Row: { user_id: string; school_code: string | null; directorate_code: string | null }
        Insert: never
        Update: never
        Relationships: []
      }
      inventory_schools: {
        Row: { code: string; name: string; directorate_code: string }
        Insert: never
        Update: never
        Relationships: []
      }
      inventory_reports: {
        Row: {
          id: string
          school_code: string
          sender_id: string
          kind: "inventory" | "feedback" | "request" | "reply" | "school_message" | "directorate_message" | "school_register"
          parent_id: string | null
          note: string
          items: Json
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      active_sessions: {
        Row: {
          created_at: string
          device_id: string
          device_label: string
          id: string
          last_seen_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          device_id: string
          device_label?: string
          id?: string
          last_seen_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_id?: string
          device_label?: string
          id?: string
          last_seen_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          school_name: string
          subscription_expires_at: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id: string
          is_active?: boolean
          school_name?: string
          subscription_expires_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          school_name?: string
          subscription_expires_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      school_credentials: {
        Row: {
          created_at: string
          email: string
          id: string
          password_plain: string
          user_id: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          password_plain: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          password_plain?: string
          user_id?: string
        }
        Relationships: []
      }
      user_backups: {
        Row: {
          created_at: string
          data_key: string
          updated_at: string
          user_id: string
          value: Json | null
        }
        Insert: {
          created_at?: string
          data_key: string
          updated_at?: string
          user_id: string
          value?: Json | null
        }
        Update: {
          created_at?: string
          data_key?: string
          updated_at?: string
          user_id?: string
          value?: Json | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      list_directorate_staff: { Args: { p_code: string }; Returns: { user_id: string; duty: Tables<"directorate_staff">["duty"] }[] }
      manage_directorate_staff: { Args: { p_code: string; p_duty: string; p_user?: string }; Returns: undefined }
      change_directorate_material_page: {
        Args: { p_id: string; p_expected_page: number; p_expected_name: string; p_expected_unit: string;
          p_delete: boolean; p_page?: number; p_name?: string; p_unit?: string }
        Returns: undefined
      }
      correct_directorate_movement: {
        Args: { p_id: string; p_expected: string; p_delete: boolean; p_date?: string; p_reference?: string;
          p_party?: string; p_quantity?: number; p_serial_from?: number; p_serial_to?: number; p_signed_by?: string }
        Returns: undefined
      }
      add_directorate_material: { Args: { p_register: string; p_page: number; p_name: string; p_unit: string; p_desk?: string }; Returns: string }
      post_directorate_movement: {
        Args: { p_id: string; p_material: string; p_direction: string; p_date: string; p_reference: string; p_party: string;
          p_quantity: number; p_serial_from?: number; p_serial_to?: number; p_signed_by?: string; p_school?: string; p_custody_material?: string }
        Returns: undefined
      }
      find_custody_materials: { Args: Record<PropertyKey, never>; Returns: { id: string; name: string; unit: string; page_no: number }[] }
      list_school_deliveries: { Args: { p_school: string; p_before?: string }; Returns: { id: string; name: string; unit: string; register: string;
        posted_on: string; reference: string; quantity: number; direction: "receive" | "issue"; recorded_at: string }[] }
      compare_school_supplies: { Args: { p_school: string }; Returns: { name: string; unit: string; issued: number; item_names_found: number; reported: number | null }[] }
      link_school_national_login: { Args: { p_number: string; p_user: string }; Returns: undefined }
      list_inventory_admin: { Args: Record<PropertyKey, never>; Returns: Json }
      save_inventory_admin: {
        Args: { action: string; code: string; account_id?: string; school_name?: string; directorate?: string }
        Returns: undefined
      }
      send_inventory_report: {
        Args: {
          report_id: string
          target_school: string
          report_kind: string
          report_note: string
          report_items: Json
          reply_to?: string
        }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "school"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "school"],
    },
  },
} as const
