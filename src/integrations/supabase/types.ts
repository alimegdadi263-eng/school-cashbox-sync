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
      directorate_material_year_summaries: {
        Row: { directorate_code: string; archive_year: number; updated_at: string; summary: Json }
        Insert: never; Update: never; Relationships: []
      }
      school_register_submissions: {
        Row: { id: string; school_code: string; sender_id: string; snapshot: boolean; entries: Json; created_at: string; approved_at: string | null; approved_by: string | null; rejected_at: string | null; rejected_by: string | null; rejection_reason: string | null }
        Insert: never; Update: never; Relationships: []
      }
      directorate_school_register: {
        Row: { school_code: string; category: string; page: number; material: Json; source_id: string; source_created_at: string; removed_at: string | null }
        Insert: never; Update: never; Relationships: []
      }
      directorate_employee_receipts: {
        Row: { id: string; directorate_code: string; created_by: string; created_at: string; details: Json; entries: Json; revision: number }
        Insert: never; Update: never; Relationships: []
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
        ComputedFields: never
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
      directorate_materials: {
        Row: {
          book_no: number
          desk: string
          directorate_code: string
          id: string
          name: string
          page_no: number
          register: string
          unit: string
        }
        ComputedFields: never
        Insert: {
          book_no?: number
          desk: string
          directorate_code: string
          id?: string
          name: string
          page_no: number
          register: string
          unit: string
        }
        Update: {
          book_no?: number
          desk?: string
          directorate_code?: string
          id?: string
          name?: string
          page_no?: number
          register?: string
          unit?: string
        }
        Relationships: []
      }
      directorate_movement_audit: {
        Row: {
          changed_at: string
          changed_by: string
          id: number
          old_counterpart: Json | null
          old_movement: NonNullable<Json>
          operation: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by: string
          id?: never
          old_counterpart?: Json | null
          old_movement: NonNullable<Json>
          operation: string
        }
        Update: {
          changed_at?: string
          changed_by?: string
          id?: never
          old_counterpart?: Json | null
          old_movement?: NonNullable<Json>
          operation?: string
        }
        Relationships: []
      }
      directorate_movements: {
        Row: {
          created_by: string | null
          custody_document_pending: boolean
          direction: string
          id: string
          material_id: string
          parent_id: string | null
          party: string
          posted_on: string
          quantity: number
          recorded_at: string
          reference: string
          revision_at: string | null
          school_code: string | null
          serial_from: number | null
          serial_to: number | null
          signed_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_by?: string | null
          direction: string
          id: string
          material_id: string
          parent_id?: string | null
          party: string
          posted_on: string
          quantity: number
          recorded_at?: string
          reference: string
          revision_at?: string | null
          school_code?: string | null
          serial_from?: number | null
          serial_to?: number | null
          signed_by?: string | null
        }
        Update: {
          created_by?: string | null
          direction?: string
          id?: string
          material_id?: string
          parent_id?: string | null
          party?: string
          posted_on?: string
          quantity?: number
          recorded_at?: string
          reference?: string
          revision_at?: string | null
          school_code?: string | null
          serial_from?: number | null
          serial_to?: number | null
          signed_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "directorate_movements_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "directorate_materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "directorate_movements_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: true
            referencedRelation: "directorate_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "directorate_movements_school_code_fkey"
            columns: ["school_code"]
            isOneToOne: false
            referencedRelation: "inventory_schools"
            referencedColumns: ["code"]
          },
        ]
      }
      directorate_school_directory: {
        Row: {
          directorate_code: string
          list_order: number
          name: string
          national_number: string | null
        }
        ComputedFields: never
        Insert: {
          directorate_code: string
          list_order: number
          name: string
          national_number?: string | null
        }
        Update: {
          directorate_code?: string
          list_order?: number
          name?: string
          national_number?: string | null
        }
        Relationships: []
      }
      education_circulars: {
        Row: { id: string; title: string; created_at: string; body: string; directorate_code: string; author: string }
        Insert: never
        Update: never
        Relationships: []
      }
      education_circular_deliveries: {
        Row: { circular_id: string; school_code: string; report_id: string; read_at: string | null }
        Insert: never
        Update: never
        Relationships: []
      }
      education_director_audit: {
        Row: { id: number; directorate_code: string; actor: string; action: string; target: string; reason: string; created_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
      school_material_needs: {
        Row: { school_code: string; material: string; unit: string; needed: number; surplus: number; updated_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
      directorate_portal_status: {
        Row: { id: number; enabled: boolean }
        Insert: never
        Update: { enabled?: boolean }
        Relationships: []
      }
      directorate_circular_drafts: {
        Row: { id: string; user_id: string; audience: "ministry" | "schools"; number: string; circular_date: string; corresponding: string; subject: string; body: string; copies: string; updated_at: string }
        Insert: Omit<Database["public"]["Tables"]["directorate_circular_drafts"]["Row"], "id" | "user_id" | "updated_at">
        Update: Partial<Database["public"]["Tables"]["directorate_circular_drafts"]["Insert"]> & { updated_at?: string }
        Relationships: []
      }
      directorate_forms_staff: {
        Row: { user_id: string; directorate_code: string }
        Insert: never
        Update: never
        Relationships: []
      }
      directorate_staff_names: {
        Row: { directorate_code: string; duty: string; display_name: string }
        Insert: never
        Update: never
        Relationships: []
      }
      directorate_staff: {
        Row: {
          is_education_director: boolean
          directorate_code: string
          duty: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          directorate_code: string
          duty: string
          user_id: string
        }
        Update: {
          directorate_code?: string
          duty?: string
          user_id?: string
        }
        Relationships: []
      }
      school_supply_form_deliveries: {
        Row: { school_code: string; object_path: string; sent_at: string }
        Insert: never; Update: never; Relationships: []
      }
      inventory_members: {
        Row: {
          directorate_code: string | null
          school_code: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          directorate_code?: string | null
          school_code?: string | null
          user_id: string
        }
        Update: {
          directorate_code?: string | null
          school_code?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_members_school_code_fkey"
            columns: ["school_code"]
            isOneToOne: false
            referencedRelation: "inventory_schools"
            referencedColumns: ["code"]
          },
        ]
      }
      inventory_reports: {
        Row: {
          is_education_circular: boolean
          created_at: string
          id: string
          items: NonNullable<Json>
          kind: string
          note: string
          parent_id: string | null
          school_code: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          items?: NonNullable<Json>
          kind: string
          note?: string
          parent_id?: string | null
          school_code: string
          sender_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          items?: NonNullable<Json>
          kind?: string
          note?: string
          parent_id?: string | null
          school_code?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_reports_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "inventory_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_reports_school_code_fkey"
            columns: ["school_code"]
            isOneToOne: false
            referencedRelation: "inventory_schools"
            referencedColumns: ["code"]
          },
        ]
      }
      inventory_schools: {
        Row: {
          code: string
          directorate_code: string
          name: string
        }
        ComputedFields: never
        Insert: {
          code: string
          directorate_code: string
          name: string
        }
        Update: {
          code?: string
          directorate_code?: string
          name?: string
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
        ComputedFields: never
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
        ComputedFields: never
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
      school_national_logins: {
        Row: {
          national_number: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          national_number: string
          user_id: string
        }
        Update: {
          national_number?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_national_logins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "inventory_members"
            referencedColumns: ["user_id"]
          },
        ]
      }
      school_section_access: {
        Row: {
          sections: string[]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          sections?: string[]
          user_id: string
        }
        Update: {
          sections?: string[]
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
        ComputedFields: never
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
        ComputedFields: never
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
      list_directorate_material_statistics: {
        Args: { p_desk: string }
        Returns: { material_id: string; register: string; book_no: number; page_no: number; name: string; unit: string; balance: number }[]
      }
      set_directorate_staff_name: {
        Args: { p_duty: string; p_name: string }
        Returns: string
      }
      prepare_material_archive_cleanup: { Args: { p_year: number }; Returns: Json }
      close_material_archive_year: { Args: { p_year: number; p_report_ids: string[] }; Returns: number }
      set_custody_transfer_document: {
        Args: { p_id: string; p_expected: string; p_reference: string }
        Returns: undefined
      }
      get_school_source_register_pages: { Args: { p_school: string; p_category?: string; p_search?: string; p_offset?: number }; Returns: Json }
      list_pending_school_registers: { Args: Record<PropertyKey, never>; Returns: { school_code: string; pending: number }[] }
      remove_school_source_register_page: { Args: { p_id: string; p_category: string; p_page: number }; Returns: undefined }
      list_custom_approved_register_categories: { Args: { p_school: string }; Returns: string[] }
      compare_school_register_pages: { Args: { p_school: string; p_offset?: number }; Returns: Json }
      submit_school_register_pages: { Args: { p_id: string; p_snapshot: boolean; p_entries: Json }; Returns: undefined }
      edit_education_approved_material: { Args: {
        p_school: string; p_category: string; p_page: number; p_expected: Json; p_name: string; p_unit: string;
        p_balance: number; p_existing: number; p_reason: string
      }; Returns: undefined }
      assign_education_director: { Args: { p_code: string; p_user: string | null }; Returns: undefined }
      hide_education_director_audit_entry: { Args: { p_id: number }; Returns: undefined }
      withdraw_education_circular: { Args: { p_id: string }; Returns: undefined }
      withdraw_inventory_message: { Args: { p_id: string }; Returns: undefined }
      send_directorate_supply_form: { Args: { p_filename: string; p_school: string | null }; Returns: number }
      search_directorate_documents: { Args: { p_reference: string; p_offset?: number }; Returns: {
        id: string; material_id: string; desk: "custody" | "supplies"; register: Tables<"directorate_materials">["register"];
        page_no: number; material_name: string; unit: string; direction: string; reference: string; party: string;
        posted_on: string; quantity: number; related_reference: string | null; related_pending: boolean
      }[] }
      education_school_overview: { Args: Record<PropertyKey, never>; Returns: {
        code: string; name: string; last_sync: string | null; statistics: number; pending: number
      }[] }
      send_education_circular: { Args: { p_id: string; p_title: string; p_body: string; p_schools?: string[] }; Returns: undefined }
      read_education_circular: { Args: { p_report: string }; Returns: string }
      save_school_material_need: { Args: { p_material: string; p_unit: string; p_needed: number; p_surplus: number }; Returns: undefined }
      education_material_statistics: { Args: { p_search: string }; Returns: {
        school: string; name: string; material: string; unit: string; existing: number | null; needed: number | null; surplus: number | null
      }[] }
      remove_approved_school_register_page: { Args: { p_school: string; p_category: string; p_page: number; p_source: string; p_reason?: string }; Returns: undefined }
      reject_school_register_pages: { Args: { p_id: string; p_reason: string }; Returns: undefined }
      approve_school_register_pages: { Args: { p_id: string }; Returns: undefined }
      save_directorate_employee_receipt: { Args: { p_id: string; p_details: Json; p_entries: Json; p_expected_revision?: number }; Returns: undefined }
      delete_directorate_employee_receipt: { Args: { p_id: string; p_expected_revision: number }; Returns: undefined }
      remove_school_report: { Args: { p_report: string; p_school: string }; Returns: undefined }
      send_school_library: { Args: { p_id: string; p_entries: Json }; Returns: undefined }
      get_school_library: { Args: { p_school: string }; Returns: { items: Json; created_at: string; id: string }[] }
      get_my_school_identity: { Args: Record<PropertyKey, never>; Returns: { school_name: string; principal_name: string | null }[] }
      list_directorate_register_books: {
        Args: { p_desk: string; p_register: string }
        Returns: number[]
      }
      list_pending_custody_transfers: {
        Args: Record<PropertyKey, never>
        Returns: { id: string; material_name: string; unit: string; quantity: number; reference: string; posted_on: string; expected: string; source_register: string; serial_from: number | null; serial_to: number | null }[]
      }
      send_custody_transfer: {
        Args: { p_id: string; p_material: string; p_date: string; p_reference: string; p_quantity: number; p_serial_from?: number; p_serial_to?: number; p_signed_by?: string }
        Returns: undefined
      }
      receive_custody_transfer: {
        Args: { p_id: string; p_expected: string; p_material: string; p_reference: string }
        Returns: undefined
      }
      receive_custody_transfer_on_new_page: {
        Args: { p_id: string; p_expected: string; p_register: string; p_book: number; p_page: number; p_reference: string }
        Returns: string
      }
      list_custody_transfer_matching_pages: {
        Args: { p_id: string; p_register: string; p_book: number }
        Returns: { id: string; page_no: number; unit: string }[]
      }
      add_directorate_register_book: {
        Args: { p_desk: string; p_register: string; p_book: number }
        Returns: undefined
      }
      list_directorate_custody_transfer_pages: {
        Args: Record<PropertyKey, never>
        Returns: { id: string; name: string; unit: string; page_no: number; book_no: number }[]
      }
      add_directorate_material:
        | {
            Args: { p_register: string; p_page: number; p_name: string; p_unit: string; p_desk: string; p_book: number }
            Returns: string
          }
        | {
            Args: {
              p_name: string
              p_page: number
              p_register: string
              p_unit: string
            }
            Returns: string
          }
        | {
            Args: {
              p_desk: string
              p_name: string
              p_page: number
              p_register: string
              p_unit: string
            }
            Returns: string
          }
      change_directorate_material_page: {
        Args: {
          p_delete: boolean
          p_expected_name: string
          p_reason?: string
          p_expected_page: number
          p_expected_unit: string
          p_id: string
          p_name?: string
          p_page?: number
          p_unit?: string
        }
        Returns: undefined
      }
      compare_school_supplies: {
        Args: { p_school: string }
        Returns: {
          issued: number
          item_names_found: number
          name: string
          reported: number
          unit: string
        }[]
      }
      correct_directorate_movement: {
        Args: {
          p_date?: string
          p_delete: boolean
          p_expected: string
          p_reason?: string
          p_id: string
          p_party?: string
          p_quantity?: number
          p_reference?: string
          p_serial_from?: number
          p_serial_to?: number
          p_signed_by?: string
        }
        Returns: undefined
      }
      find_custody_materials: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
          page_no: number
          unit: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      link_school_national_login: {
        Args: { p_number: string; p_user: string }
        Returns: undefined
      }
      list_directorate_staff: {
        Args: { p_code: string }
        Returns: {
          duty: string
          user_id: string
        }[]
      }
      list_inventory_admin: { Args: Record<PropertyKey, never>; Returns: Json }
      list_school_deliveries: {
        Args: { p_before?: string; p_school: string }
        Returns: {
          direction: string
          id: string
          name: string
          posted_on: string
          quantity: number
          recorded_at: string
          reference: string
          register: string
          unit: string
        }[]
      }
      manage_directorate_staff: {
        Args: { p_code: string; p_duty: string; p_user?: string }
        Returns: undefined
      }
      post_directorate_opening_balance: {
        Args: {
          p_id: string
          p_material: string
          p_date: string
          p_quantity: number
          p_serial_from?: number
          p_serial_to?: number
        }
        Returns: undefined
      }
      post_directorate_movement: {
        Args: {
          p_custody_material?: string
          p_date: string
          p_direction: string
          p_id: string
          p_material: string
          p_party: string
          p_quantity: number
          p_reference: string
          p_school?: string
          p_serial_from?: number
          p_serial_to?: number
          p_signed_by?: string
        }
        Returns: undefined
      }
      save_inventory_admin: {
        Args: {
          account_id?: string
          action: string
          code: string
          directorate?: string
          school_name?: string
        }
        Returns: undefined
      }
      send_inventory_report: {
        Args: {
          reply_to?: string
          report_id: string
          report_items: Json
          report_kind: string
          report_note: string
          target_school: string
        }
        Returns: string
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
