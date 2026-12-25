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
      admin_school_access_log: {
        Row: {
          administrator_id: string
          id: number
          requested_at: string
          school_user_id: string
        }
        ComputedFields: never
        Insert: {
          administrator_id: string
          id?: never
          requested_at?: string
          school_user_id: string
        }
        Update: {
          administrator_id?: string
          id?: never
          requested_at?: string
          school_user_id?: string
        }
        Relationships: []
      }
      directorate_circular_drafts: {
        Row: {
          audience: string
          body: string
          circular_date: string
          copies: string
          corresponding: string
          id: string
          number: string
          subject: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audience: string
          body: string
          circular_date: string
          copies: string
          corresponding: string
          id?: string
          number: string
          subject: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          audience?: string
          body?: string
          circular_date?: string
          copies?: string
          corresponding?: string
          id?: string
          number?: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      directorate_employee_receipts: {
        Row: {
          created_at: string
          created_by: string
          details: NonNullable<Json>
          directorate_code: string
          entries: NonNullable<Json>
          id: string
          revision: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          details: NonNullable<Json>
          directorate_code: string
          entries: NonNullable<Json>
          id: string
          revision?: number
        }
        Update: {
          created_at?: string
          created_by?: string
          details?: NonNullable<Json>
          directorate_code?: string
          entries?: NonNullable<Json>
          id?: string
          revision?: number
        }
        Relationships: []
      }
      directorate_forms_staff: {
        Row: {
          directorate_code: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          directorate_code: string
          user_id: string
        }
        Update: {
          directorate_code?: string
          user_id?: string
        }
        Relationships: []
      }
      directorate_material_year_summaries: {
        Row: {
          archive_year: number
          directorate_code: string
          summary: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archive_year: number
          directorate_code: string
          summary: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          archive_year?: number
          directorate_code?: string
          summary?: NonNullable<Json>
          updated_at?: string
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
          custody_document_pending?: boolean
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
          custody_document_pending?: boolean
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
      directorate_portal_status: {
        Row: {
          enabled: boolean
          id: number
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id: number
        }
        Update: {
          enabled?: boolean
          id?: number
        }
        Relationships: []
      }
      directorate_register_books: {
        Row: {
          book_no: number
          desk: string
          directorate_code: string
          register: string
        }
        ComputedFields: never
        Insert: {
          book_no: number
          desk: string
          directorate_code: string
          register: string
        }
        Update: {
          book_no?: number
          desk?: string
          directorate_code?: string
          register?: string
        }
        Relationships: []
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
      directorate_school_register: {
        Row: {
          category: string
          material: NonNullable<Json>
          page: number
          removed_at: string | null
          school_code: string
          source_created_at: string
          source_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          material: NonNullable<Json>
          page: number
          removed_at?: string | null
          school_code: string
          source_created_at: string
          source_id: string
        }
        Update: {
          category?: string
          material?: NonNullable<Json>
          page?: number
          removed_at?: string | null
          school_code?: string
          source_created_at?: string
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "directorate_school_register_school_code_fkey"
            columns: ["school_code"]
            isOneToOne: false
            referencedRelation: "inventory_schools"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "directorate_school_register_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "school_register_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      directorate_school_register_removals: {
        Row: {
          category: string
          id: number
          material: NonNullable<Json>
          page: number
          removed_at: string
          removed_by: string
          school_code: string
          source_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          id?: never
          material: NonNullable<Json>
          page: number
          removed_at?: string
          removed_by: string
          school_code: string
          source_id: string
        }
        Update: {
          category?: string
          id?: never
          material?: NonNullable<Json>
          page?: number
          removed_at?: string
          removed_by?: string
          school_code?: string
          source_id?: string
        }
        Relationships: []
      }
      directorate_staff: {
        Row: {
          directorate_code: string
          duty: string
          is_education_director: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          directorate_code: string
          duty: string
          is_education_director?: boolean
          user_id: string
        }
        Update: {
          directorate_code?: string
          duty?: string
          is_education_director?: boolean
          user_id?: string
        }
        Relationships: []
      }
      directorate_staff_names: {
        Row: {
          directorate_code: string
          display_name: string
          duty: string
        }
        ComputedFields: never
        Insert: {
          directorate_code: string
          display_name: string
          duty: string
        }
        Update: {
          directorate_code?: string
          display_name?: string
          duty?: string
        }
        Relationships: []
      }
      education_circular_deliveries: {
        Row: {
          circular_id: string
          read_at: string | null
          report_id: string
          school_code: string
        }
        ComputedFields: never
        Insert: {
          circular_id: string
          read_at?: string | null
          report_id: string
          school_code: string
        }
        Update: {
          circular_id?: string
          read_at?: string | null
          report_id?: string
          school_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "education_circular_deliveries_circular_id_fkey"
            columns: ["circular_id"]
            isOneToOne: false
            referencedRelation: "education_circulars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "education_circular_deliveries_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: true
            referencedRelation: "inventory_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "education_circular_deliveries_school_code_fkey"
            columns: ["school_code"]
            isOneToOne: false
            referencedRelation: "inventory_schools"
            referencedColumns: ["code"]
          },
        ]
      }
      education_circulars: {
        Row: {
          author: string
          body: string
          created_at: string
          directorate_code: string
          id: string
          title: string
          withdrawn_at: string | null
          withdrawn_by: string | null
        }
        ComputedFields: never
        Insert: {
          author?: string
          body: string
          created_at?: string
          directorate_code: string
          id: string
          title: string
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Update: {
          author?: string
          body?: string
          created_at?: string
          directorate_code?: string
          id?: string
          title?: string
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Relationships: []
      }
      education_director_audit: {
        Row: {
          action: string
          actor: string
          created_at: string
          directorate_code: string
          hidden_at: string | null
          hidden_by: string | null
          id: number
          reason: string
          target: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string
          created_at?: string
          directorate_code: string
          hidden_at?: string | null
          hidden_by?: string | null
          id?: never
          reason: string
          target: string
        }
        Update: {
          action?: string
          actor?: string
          created_at?: string
          directorate_code?: string
          hidden_at?: string | null
          hidden_by?: string | null
          id?: never
          reason?: string
          target?: string
        }
        Relationships: []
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
          created_at: string
          id: string
          is_education_circular: boolean
          items: NonNullable<Json>
          kind: string
          note: string
          parent_id: string | null
          removed_at: string | null
          removed_by: string | null
          school_code: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          is_education_circular?: boolean
          items?: NonNullable<Json>
          kind: string
          note?: string
          parent_id?: string | null
          removed_at?: string | null
          removed_by?: string | null
          school_code: string
          sender_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_education_circular?: boolean
          items?: NonNullable<Json>
          kind?: string
          note?: string
          parent_id?: string | null
          removed_at?: string | null
          removed_by?: string | null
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
      school_material_needs: {
        Row: {
          material: string
          needed: number
          school_code: string
          surplus: number
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          material: string
          needed: number
          school_code: string
          surplus: number
          unit: string
          updated_at?: string
        }
        Update: {
          material?: string
          needed?: number
          school_code?: string
          surplus?: number
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_material_needs_school_code_fkey"
            columns: ["school_code"]
            isOneToOne: false
            referencedRelation: "inventory_schools"
            referencedColumns: ["code"]
          },
        ]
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
      school_principal_directory: {
        Row: {
          national_number: string
          principal_name: string
        }
        ComputedFields: never
        Insert: {
          national_number: string
          principal_name: string
        }
        Update: {
          national_number?: string
          principal_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_principal_directory_national_number_fkey"
            columns: ["national_number"]
            isOneToOne: true
            referencedRelation: "directorate_school_directory"
            referencedColumns: ["national_number"]
          },
        ]
      }
      school_register_page_deletions: {
        Row: {
          category: string
          created_at: string
          id: string
          page: number
          school_code: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          id: string
          page: number
          school_code: string
          sender_id: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          page?: number
          school_code?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_register_page_deletions_school_code_fkey"
            columns: ["school_code"]
            isOneToOne: false
            referencedRelation: "inventory_schools"
            referencedColumns: ["code"]
          },
        ]
      }
      school_register_submissions: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          entries: NonNullable<Json>
          id: string
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          school_code: string
          sender_id: string
          snapshot: boolean
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          entries: NonNullable<Json>
          id: string
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          school_code: string
          sender_id: string
          snapshot: boolean
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          entries?: NonNullable<Json>
          id?: string
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          school_code?: string
          sender_id?: string
          snapshot?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "school_register_submissions_school_code_fkey"
            columns: ["school_code"]
            isOneToOne: false
            referencedRelation: "inventory_schools"
            referencedColumns: ["code"]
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
      school_supply_form_deliveries: {
        Row: {
          object_path: string
          school_code: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          object_path: string
          school_code: string
          sent_at?: string
        }
        Update: {
          object_path?: string
          school_code?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_supply_form_deliveries_school_code_fkey"
            columns: ["school_code"]
            isOneToOne: false
            referencedRelation: "inventory_schools"
            referencedColumns: ["code"]
          },
        ]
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
      add_directorate_material:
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
        | {
            Args: {
              p_book: number
              p_desk: string
              p_name: string
              p_page: number
              p_register: string
              p_unit: string
            }
            Returns: string
          }
      add_directorate_register_book: {
        Args: { p_book: number; p_desk: string; p_register: string }
        Returns: undefined
      }
      approve_school_register_pages: {
        Args: { p_id: string }
        Returns: undefined
      }
      assign_education_director: {
        Args: { p_code: string; p_user: string }
        Returns: undefined
      }
      change_directorate_material_page: {
        Args: {
          p_delete: boolean
          p_expected_name: string
          p_expected_page: number
          p_expected_unit: string
          p_id: string
          p_name?: string
          p_page?: number
          p_reason?: string
          p_unit?: string
        }
        Returns: undefined
      }
      change_directorate_material_page_base: {
        Args: {
          p_delete: boolean
          p_expected_name: string
          p_expected_page: number
          p_expected_unit: string
          p_id: string
          p_name?: string
          p_page?: number
          p_unit?: string
        }
        Returns: undefined
      }
      close_material_archive_year: {
        Args: { p_report_ids: string[]; p_year: number }
        Returns: number
      }
      compare_school_register_pages: {
        Args: { p_offset?: number; p_school: string }
        Returns: Json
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
          p_id: string
          p_party?: string
          p_quantity?: number
          p_reason?: string
          p_reference?: string
          p_serial_from?: number
          p_serial_to?: number
          p_signed_by?: string
        }
        Returns: undefined
      }
      correct_directorate_movement_base: {
        Args: {
          p_date?: string
          p_delete: boolean
          p_expected: string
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
      delete_directorate_employee_receipt: {
        Args: { p_expected_revision: number; p_id: string }
        Returns: undefined
      }
      edit_education_approved_material: {
        Args: {
          p_balance: number
          p_category: string
          p_existing: number
          p_expected: Json
          p_name: string
          p_page: number
          p_reason: string
          p_school: string
          p_unit: string
        }
        Returns: undefined
      }
      education_director_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      education_material_statistics: {
        Args: { p_search: string }
        Returns: {
          existing: number
          material: string
          name: string
          needed: number
          school: string
          surplus: number
          unit: string
        }[]
      }
      education_school_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          code: string
          last_sync: string
          name: string
          pending: number
          statistics: number
        }[]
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
      get_my_school_identity: {
        Args: Record<PropertyKey, never>
        Returns: {
          principal_name: string
          school_name: string
        }[]
      }
      get_school_library: {
        Args: { p_school: string }
        Returns: {
          created_at: string
          id: string
          items: Json
        }[]
      }
      get_school_source_register_pages: {
        Args: {
          p_category?: string
          p_offset?: number
          p_school: string
          p_search?: string
        }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hide_education_director_audit_entry: {
        Args: { p_id: number }
        Returns: undefined
      }
      link_school_national_login: {
        Args: { p_number: string; p_user: string }
        Returns: undefined
      }
      list_custody_transfer_matching_pages: {
        Args: { p_book: number; p_id: string; p_register: string }
        Returns: {
          id: string
          page_no: number
          unit: string
        }[]
      }
      list_custom_approved_register_categories: {
        Args: { p_school: string }
        Returns: string[]
      }
      list_directorate_custody_transfer_pages: {
        Args: Record<PropertyKey, never>
        Returns: {
          book_no: number
          id: string
          name: string
          page_no: number
          unit: string
        }[]
      }
      list_directorate_material_statistics: {
        Args: { p_desk: string }
        Returns: {
          balance: number
          book_no: number
          material_id: string
          name: string
          page_no: number
          register: string
          unit: string
        }[]
      }
      list_directorate_register_books: {
        Args: { p_desk: string; p_register: string }
        Returns: number[]
      }
      list_directorate_staff: {
        Args: { p_code: string }
        Returns: {
          duty: string
          user_id: string
        }[]
      }
      list_inventory_admin: { Args: Record<PropertyKey, never>; Returns: Json }
      list_pending_custody_transfers: {
        Args: Record<PropertyKey, never>
        Returns: {
          expected: string
          id: string
          material_name: string
          posted_on: string
          quantity: number
          reference: string
          serial_from: number
          serial_to: number
          source_register: string
          unit: string
        }[]
      }
      list_pending_school_registers: {
        Args: Record<PropertyKey, never>
        Returns: {
          pending: number
          school_code: string
        }[]
      }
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
      material_archive_cleanup_candidates: {
        Args: { p_directorate: string; p_year: number }
        Returns: {
          id: string
        }[]
      }
      normalize_custody_material_text: {
        Args: { value: string }
        Returns: string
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
      post_directorate_opening_balance: {
        Args: {
          p_date: string
          p_id: string
          p_material: string
          p_quantity: number
          p_serial_from?: number
          p_serial_to?: number
        }
        Returns: undefined
      }
      prepare_material_archive_cleanup: {
        Args: { p_year: number }
        Returns: Json
      }
      read_education_circular: { Args: { p_report: string }; Returns: string }
      receive_custody_transfer: {
        Args: {
          p_expected: string
          p_id: string
          p_material: string
          p_reference: string
        }
        Returns: undefined
      }
      receive_custody_transfer_on_new_page: {
        Args: {
          p_book: number
          p_expected: string
          p_id: string
          p_page: number
          p_reference: string
          p_register: string
        }
        Returns: string
      }
      reject_school_register_pages: {
        Args: { p_id: string; p_reason: string }
        Returns: undefined
      }
      remove_approved_school_register_page: {
        Args: {
          p_category: string
          p_page: number
          p_reason?: string
          p_school: string
          p_source: string
        }
        Returns: undefined
      }
      remove_approved_school_register_page_base: {
        Args: {
          p_category: string
          p_page: number
          p_school: string
          p_source: string
        }
        Returns: undefined
      }
      remove_school_report: {
        Args: { p_report: string; p_school: string }
        Returns: undefined
      }
      remove_school_source_register_page: {
        Args: { p_category: string; p_id: string; p_page: number }
        Returns: undefined
      }
      save_directorate_employee_receipt:
        | {
            Args: { p_details: Json; p_entries: Json; p_id: string }
            Returns: undefined
          }
        | {
            Args: {
              p_details: Json
              p_entries: Json
              p_expected_revision: number
              p_id: string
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
      save_school_material_need: {
        Args: {
          p_material: string
          p_needed: number
          p_surplus: number
          p_unit: string
        }
        Returns: undefined
      }
      search_directorate_documents: {
        Args: { p_offset?: number; p_reference: string }
        Returns: {
          desk: string
          direction: string
          id: string
          material_id: string
          material_name: string
          page_no: number
          party: string
          posted_on: string
          quantity: number
          reference: string
          register: string
          related_pending: boolean
          related_reference: string
          unit: string
        }[]
      }
      send_custody_transfer: {
        Args: {
          p_date: string
          p_id: string
          p_material: string
          p_quantity: number
          p_reference: string
          p_serial_from?: number
          p_serial_to?: number
          p_signed_by?: string
        }
        Returns: undefined
      }
      send_directorate_supply_form: {
        Args: { p_filename: string; p_school: string }
        Returns: number
      }
      send_education_circular: {
        Args: {
          p_body: string
          p_id: string
          p_schools?: string[]
          p_title: string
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
      send_school_library: {
        Args: { p_entries: Json; p_id: string }
        Returns: undefined
      }
      set_custody_transfer_document: {
        Args: { p_expected: string; p_id: string; p_reference: string }
        Returns: undefined
      }
      set_directorate_staff_name: {
        Args: { p_duty: string; p_name: string }
        Returns: string
      }
      submit_school_register_pages: {
        Args: { p_entries: Json; p_id: string; p_snapshot: boolean }
        Returns: undefined
      }
      withdraw_education_circular: {
        Args: { p_id: string }
        Returns: undefined
      }
      withdraw_inventory_message: { Args: { p_id: string }; Returns: undefined }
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
