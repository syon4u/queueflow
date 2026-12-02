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
    PostgrestVersion: "12.2.3 (519615d)"
  }
  public: {
    Tables: {
      admin_sessions: {
        Row: {
          created_at: string | null
          expires_at: string
          id: string
          ip_address: unknown
          revoked_at: string | null
          session_token: string
          updated_at: string | null
          user_agent: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          expires_at: string
          id?: string
          ip_address?: unknown
          revoked_at?: string | null
          session_token: string
          updated_at?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          expires_at?: string
          id?: string
          ip_address?: unknown
          revoked_at?: string | null
          session_token?: string
          updated_at?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      appointment_history: {
        Row: {
          appointment_id: string | null
          change_type: string
          changed_by: string | null
          created_at: string | null
          id: string
          new_value: Json | null
          old_value: Json | null
          reason: string | null
        }
        Insert: {
          appointment_id?: string | null
          change_type: string
          changed_by?: string | null
          created_at?: string | null
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          reason?: string | null
        }
        Update: {
          appointment_id?: string | null
          change_type?: string
          changed_by?: string | null
          created_at?: string | null
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "appointment_history_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_reminders: {
        Row: {
          appointment_id: string | null
          created_at: string | null
          error_message: string | null
          id: string
          reminder_type: string
          scheduled_for: string
          sent_at: string | null
          status: string | null
        }
        Insert: {
          appointment_id?: string | null
          created_at?: string | null
          error_message?: string | null
          id?: string
          reminder_type: string
          scheduled_for: string
          sent_at?: string | null
          status?: string | null
        }
        Update: {
          appointment_id?: string | null
          created_at?: string | null
          error_message?: string | null
          id?: string
          reminder_type?: string
          scheduled_for?: string
          sent_at?: string | null
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "appointment_reminders_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          assigned_staff_id: string | null
          handoff_version: number
          check_in_time: string | null
          created_at: string
          customer_id: string
          end_time: string | null
          id: string
          location_id: string
          notes: string | null
          reason_for_visit: string | null
          scheduled_time: string
          service_id: string
          staff_id: string | null
          start_time: string | null
          status: Database["public"]["Enums"]["appointment_status"]
          updated_at: string
        }
        Insert: {
          assigned_staff_id?: string | null
          handoff_version?: number
          check_in_time?: string | null
          created_at?: string
          customer_id: string
          end_time?: string | null
          id?: string
          location_id: string
          notes?: string | null
          reason_for_visit?: string | null
          scheduled_time: string
          service_id: string
          staff_id?: string | null
          start_time?: string | null
          status?: Database["public"]["Enums"]["appointment_status"]
          updated_at?: string
        }
        Update: {
          assigned_staff_id?: string | null
          handoff_version?: number
          check_in_time?: string | null
          created_at?: string
          customer_id?: string
          end_time?: string | null
          id?: string
          location_id?: string
          notes?: string | null
          reason_for_visit?: string | null
          scheduled_time?: string
          service_id?: string
          staff_id?: string | null
          start_time?: string | null
          status?: Database["public"]["Enums"]["appointment_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_appointments_customer"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_appointments_location"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_appointments_service"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          created_at: string | null
          id: string
          ip_address: unknown
          new_values: Json | null
          old_values: Json | null
          resource_id: string | null
          resource_type: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          action: string
          created_at?: string | null
          id?: string
          ip_address?: unknown
          new_values?: Json | null
          old_values?: Json | null
          resource_id?: string | null
          resource_type: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string | null
          id?: string
          ip_address?: unknown
          new_values?: Json | null
          old_values?: Json | null
          resource_id?: string | null
          resource_type?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      break_requests: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          break_type: string
          created_at: string | null
          handover_staff_id: string | null
          id: string
          notes: string | null
          requested_end: string
          requested_start: string
          staff_id: string | null
          status: string | null
          updated_at: string | null
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          break_type: string
          created_at?: string | null
          handover_staff_id?: string | null
          id?: string
          notes?: string | null
          requested_end: string
          requested_start: string
          staff_id?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          break_type?: string
          created_at?: string | null
          handover_staff_id?: string | null
          id?: string
          notes?: string | null
          requested_end?: string
          requested_start?: string
          staff_id?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "break_requests_handover_staff_id_fkey"
            columns: ["handover_staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "break_requests_handover_staff_id_fkey"
            columns: ["handover_staff_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "break_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "break_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      capacity_events: {
        Row: {
          created_at: string | null
          event_type: string
          id: string
          location_id: string
          max_capacity: number | null
          new_capacity: number | null
          notes: string | null
          old_capacity: number | null
          staff_id: string | null
        }
        Insert: {
          created_at?: string | null
          event_type: string
          id?: string
          location_id: string
          max_capacity?: number | null
          new_capacity?: number | null
          notes?: string | null
          old_capacity?: number | null
          staff_id?: string | null
        }
        Update: {
          created_at?: string | null
          event_type?: string
          id?: string
          location_id?: string
          max_capacity?: number | null
          new_capacity?: number | null
          notes?: string | null
          old_capacity?: number | null
          staff_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "capacity_events_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "capacity_events_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "capacity_events_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      capacity_settings: {
        Row: {
          created_at: string | null
          day_of_week: number
          hour_of_day: number
          id: string
          is_active: boolean | null
          location_id: string
          max_capacity: number
          service_id: string | null
          staff_multiplier: number | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          day_of_week: number
          hour_of_day: number
          id?: string
          is_active?: boolean | null
          location_id: string
          max_capacity?: number
          service_id?: string | null
          staff_multiplier?: number | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          day_of_week?: number
          hour_of_day?: number
          id?: string
          is_active?: boolean | null
          location_id?: string
          max_capacity?: number
          service_id?: string | null
          staff_multiplier?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "capacity_settings_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "capacity_settings_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      capacity_waitlist: {
        Row: {
          created_at: string | null
          customer_id: string
          expires_at: string | null
          id: string
          location_id: string
          notification_sent_at: string | null
          priority_level: number | null
          requested_time: string
          service_id: string
          status: string | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          customer_id: string
          expires_at?: string | null
          id?: string
          location_id: string
          notification_sent_at?: string | null
          priority_level?: number | null
          requested_time: string
          service_id: string
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          customer_id?: string
          expires_at?: string | null
          id?: string
          location_id?: string
          notification_sent_at?: string | null
          priority_level?: number | null
          requested_time?: string
          service_id?: string
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "capacity_waitlist_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "capacity_waitlist_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "capacity_waitlist_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      communication_templates: {
        Row: {
          content: string
          created_at: string
          id: string
          is_active: boolean | null
          name: string
          subject: string | null
          type: string
          updated_at: string
          variables: Json | null
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          name: string
          subject?: string | null
          type: string
          updated_at?: string
          variables?: Json | null
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          name?: string
          subject?: string | null
          type?: string
          updated_at?: string
          variables?: Json | null
        }
        Relationships: []
      }
      customer_communications: {
        Row: {
          created_at: string
          customer_id: string
          id: string
          message: string
          staff_id: string | null
          status: string
          subject: string | null
          template_used: string | null
          type: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          customer_id: string
          id?: string
          message: string
          staff_id?: string | null
          status?: string
          subject?: string | null
          template_used?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          customer_id?: string
          id?: string
          message?: string
          staff_id?: string | null
          status?: string
          subject?: string | null
          template_used?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_communications_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_communications_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_customer_communications_customer"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_location_services: {
        Row: {
          created_at: string
          custom_location_address: string | null
          custom_location_name: string | null
          custom_service_description: string | null
          custom_service_duration: number | null
          custom_service_name: string | null
          customer_id: string | null
          id: string
          is_custom_location: boolean | null
          is_custom_service: boolean | null
          location_id: string | null
          service_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          custom_location_address?: string | null
          custom_location_name?: string | null
          custom_service_description?: string | null
          custom_service_duration?: number | null
          custom_service_name?: string | null
          customer_id?: string | null
          id?: string
          is_custom_location?: boolean | null
          is_custom_service?: boolean | null
          location_id?: string | null
          service_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          custom_location_address?: string | null
          custom_location_name?: string | null
          custom_service_description?: string | null
          custom_service_duration?: number | null
          custom_service_name?: string | null
          customer_id?: string | null
          id?: string
          is_custom_location?: boolean | null
          is_custom_service?: boolean | null
          location_id?: string | null
          service_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_location_services_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_location_services_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_location_services_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_notes: {
        Row: {
          category: string | null
          created_at: string
          customer_id: string
          id: string
          is_important: boolean | null
          note: string
          staff_id: string | null
          tags: string[] | null
          updated_at: string
        }
        Insert: {
          category?: string | null
          created_at?: string
          customer_id: string
          id?: string
          is_important?: boolean | null
          note: string
          staff_id?: string | null
          tags?: string[] | null
          updated_at?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          customer_id?: string
          id?: string
          is_important?: boolean | null
          note?: string
          staff_id?: string | null
          tags?: string[] | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_notes_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_notes_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_customer_notes_customer"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_surveys: {
        Row: {
          appointment_id: string | null
          created_at: string | null
          customer_id: string | null
          feedback: string | null
          id: string
          rating: number | null
          submitted_at: string | null
        }
        Insert: {
          appointment_id?: string | null
          created_at?: string | null
          customer_id?: string | null
          feedback?: string | null
          id?: string
          rating?: number | null
          submitted_at?: string | null
        }
        Update: {
          appointment_id?: string | null
          created_at?: string | null
          customer_id?: string | null
          feedback?: string | null
          id?: string
          rating?: number | null
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_surveys_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_surveys_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          confirmation_number: string | null
          created_at: string
          email: string | null
          first_name: string
          id: string
          last_name: string
          phone: string | null
          updated_at: string
        }
        Insert: {
          confirmation_number?: string | null
          created_at?: string
          email?: string | null
          first_name: string
          id?: string
          last_name: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          confirmation_number?: string | null
          created_at?: string
          email?: string | null
          first_name?: string
          id?: string
          last_name?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      demand_patterns: {
        Row: {
          average_demand: number
          created_at: string
          id: string
          last_calculated: string
          location_id: string
          pattern_key: string
          pattern_type: string
          peak_demand: number
          sample_size: number
          service_id: string | null
          updated_at: string
          variance: number
        }
        Insert: {
          average_demand?: number
          created_at?: string
          id?: string
          last_calculated?: string
          location_id: string
          pattern_key: string
          pattern_type: string
          peak_demand?: number
          sample_size?: number
          service_id?: string | null
          updated_at?: string
          variance?: number
        }
        Update: {
          average_demand?: number
          created_at?: string
          id?: string
          last_calculated?: string
          location_id?: string
          pattern_key?: string
          pattern_type?: string
          peak_demand?: number
          sample_size?: number
          service_id?: string | null
          updated_at?: string
          variance?: number
        }
        Relationships: [
          {
            foreignKeyName: "demand_patterns_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "demand_patterns_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      demand_predictions: {
        Row: {
          accuracy_score: number | null
          actual_demand: number | null
          confidence_score: number
          created_at: string
          day_of_week: number
          hour_of_day: number
          id: string
          location_id: string
          model_version: string
          predicted_demand: number
          prediction_date: string
          service_id: string | null
          updated_at: string
        }
        Insert: {
          accuracy_score?: number | null
          actual_demand?: number | null
          confidence_score?: number
          created_at?: string
          day_of_week: number
          hour_of_day: number
          id?: string
          location_id: string
          model_version?: string
          predicted_demand?: number
          prediction_date: string
          service_id?: string | null
          updated_at?: string
        }
        Update: {
          accuracy_score?: number | null
          actual_demand?: number | null
          confidence_score?: number
          created_at?: string
          day_of_week?: number
          hour_of_day?: number
          id?: string
          location_id?: string
          model_version?: string
          predicted_demand?: number
          prediction_date?: string
          service_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "demand_predictions_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "demand_predictions_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          address: string | null
          capacity_buffer: number | null
          created_at: string
          current_capacity: number | null
          email: string | null
          id: string
          max_capacity: number | null
          name: string
          operating_hours: Json | null
          phone: string | null
          queue_status: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          capacity_buffer?: number | null
          created_at?: string
          current_capacity?: number | null
          email?: string | null
          id?: string
          max_capacity?: number | null
          name: string
          operating_hours?: Json | null
          phone?: string | null
          queue_status?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          capacity_buffer?: number | null
          created_at?: string
          current_capacity?: number | null
          email?: string | null
          id?: string
          max_capacity?: number | null
          name?: string
          operating_hours?: Json | null
          phone?: string | null
          queue_status?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      notification_logs: {
        Row: {
          appointment_id: string | null
          channel: string
          customer_id: string
          error_message: string | null
          id: string
          message: string
          retry_count: number
          rule_id: string | null
          sent_at: string
          status: string
        }
        Insert: {
          appointment_id?: string | null
          channel: string
          customer_id: string
          error_message?: string | null
          id?: string
          message: string
          retry_count?: number
          rule_id?: string | null
          sent_at?: string
          status?: string
        }
        Update: {
          appointment_id?: string | null
          channel?: string
          customer_id?: string
          error_message?: string | null
          id?: string
          message?: string
          retry_count?: number
          rule_id?: string | null
          sent_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_logs_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_logs_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_logs_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "notification_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_rules: {
        Row: {
          channels: string[]
          created_at: string
          enabled: boolean
          id: string
          name: string
          priority: string
          template_id: string | null
          trigger_condition: string
          trigger_type: string
          updated_at: string
        }
        Insert: {
          channels?: string[]
          created_at?: string
          enabled?: boolean
          id?: string
          name: string
          priority?: string
          template_id?: string | null
          trigger_condition: string
          trigger_type: string
          updated_at?: string
        }
        Update: {
          channels?: string[]
          created_at?: string
          enabled?: boolean
          id?: string
          name?: string
          priority?: string
          template_id?: string | null
          trigger_condition?: string
          trigger_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      performance_metrics: {
        Row: {
          appointments_completed: number | null
          avg_service_time: number | null
          created_at: string | null
          customer_satisfaction_score: number | null
          date: string
          id: string
          staff_id: string | null
          total_break_time: number | null
          updated_at: string | null
        }
        Insert: {
          appointments_completed?: number | null
          avg_service_time?: number | null
          created_at?: string | null
          customer_satisfaction_score?: number | null
          date: string
          id?: string
          staff_id?: string | null
          total_break_time?: number | null
          updated_at?: string | null
        }
        Update: {
          appointments_completed?: number | null
          avg_service_time?: number | null
          created_at?: string | null
          customer_satisfaction_score?: number | null
          date?: string
          id?: string
          staff_id?: string | null
          total_break_time?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "performance_metrics_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_metrics_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      prediction_accuracy: {
        Row: {
          accuracy_percentage: number | null
          created_at: string
          id: string
          location_id: string
          mae: number | null
          mape: number | null
          model_version: string
          prediction_date: string
          rmse: number | null
          service_id: string | null
          total_predictions: number
        }
        Insert: {
          accuracy_percentage?: number | null
          created_at?: string
          id?: string
          location_id: string
          mae?: number | null
          mape?: number | null
          model_version: string
          prediction_date: string
          rmse?: number | null
          service_id?: string | null
          total_predictions?: number
        }
        Update: {
          accuracy_percentage?: number | null
          created_at?: string
          id?: string
          location_id?: string
          mae?: number | null
          mape?: number | null
          model_version?: string
          prediction_date?: string
          rmse?: number | null
          service_id?: string | null
          total_predictions?: number
        }
        Relationships: [
          {
            foreignKeyName: "prediction_accuracy_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prediction_accuracy_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          availability_status: string | null
          created_at: string | null
          email: string | null
          first_name: string | null
          id: string
          last_name: string | null
          location_id: string | null
          phone: string | null
          status: string | null
          unavailable_reason: string | null
          unavailable_since: string | null
          updated_at: string | null
        }
        Insert: {
          availability_status?: string | null
          created_at?: string | null
          email?: string | null
          first_name?: string | null
          id: string
          last_name?: string | null
          location_id?: string | null
          phone?: string | null
          status?: string | null
          unavailable_reason?: string | null
          unavailable_since?: string | null
          updated_at?: string | null
        }
        Update: {
          availability_status?: string | null
          created_at?: string | null
          email?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          location_id?: string | null
          phone?: string | null
          status?: string | null
          unavailable_reason?: string | null
          unavailable_since?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      queue_positions: {
        Row: {
          appointment_id: string | null
          created_at: string | null
          estimated_call_time: string | null
          id: string
          location_id: string | null
          position: number
          priority_level: number | null
          updated_at: string | null
        }
        Insert: {
          appointment_id?: string | null
          created_at?: string | null
          estimated_call_time?: string | null
          id?: string
          location_id?: string | null
          position: number
          priority_level?: number | null
          updated_at?: string | null
        }
        Update: {
          appointment_id?: string | null
          created_at?: string | null
          estimated_call_time?: string | null
          id?: string
          location_id?: string | null
          position?: number
          priority_level?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_queue_positions_appointment"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_queue_positions_location"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "queue_positions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "queue_positions_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      queue_schedule: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          end_date: string
          event_type: string
          id: string
          location_id: string
          start_date: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          end_date: string
          event_type: string
          id?: string
          location_id: string
          start_date: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          end_date?: string
          event_type?: string
          id?: string
          location_id?: string
          start_date?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "queue_schedule_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      queue_schedules: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          end_datetime: string
          id: string
          is_active: boolean | null
          location_id: string
          recurring_pattern: Json | null
          schedule_type: string
          start_datetime: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          end_datetime: string
          id?: string
          is_active?: boolean | null
          location_id: string
          recurring_pattern?: Json | null
          schedule_type: string
          start_datetime: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          end_datetime?: string
          id?: string
          is_active?: boolean | null
          location_id?: string
          recurring_pattern?: Json | null
          schedule_type?: string
          start_datetime?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          admin_access: boolean
          created_at: string
          customer_access: boolean
          id: string
          power_user_access: boolean
          role: string
          staff_access: boolean
          supervisor_access: boolean
          updated_at: string
        }
        Insert: {
          admin_access?: boolean
          created_at?: string
          customer_access?: boolean
          id?: string
          power_user_access?: boolean
          role: string
          staff_access?: boolean
          supervisor_access?: boolean
          updated_at?: string
        }
        Update: {
          admin_access?: boolean
          created_at?: string
          customer_access?: boolean
          id?: string
          power_user_access?: boolean
          role?: string
          staff_access?: boolean
          supervisor_access?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      scheduling_recommendations: {
        Row: {
          applied_at: string | null
          applied_by: string | null
          created_at: string
          hour_of_day: number
          id: string
          location_id: string
          priority_score: number
          reasoning: string | null
          recommendation_date: string
          recommended_capacity: number
          recommended_staff: number
          service_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          applied_at?: string | null
          applied_by?: string | null
          created_at?: string
          hour_of_day: number
          id?: string
          location_id: string
          priority_score?: number
          reasoning?: string | null
          recommendation_date: string
          recommended_capacity?: number
          recommended_staff?: number
          service_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          applied_at?: string | null
          applied_by?: string | null
          created_at?: string
          hour_of_day?: number
          id?: string
          location_id?: string
          priority_score?: number
          reasoning?: string | null
          recommendation_date?: string
          recommended_capacity?: number
          recommended_staff?: number
          service_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scheduling_recommendations_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scheduling_recommendations_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      security_audit_log: {
        Row: {
          client_identifier: string
          created_at: string
          details: Json | null
          event_type: string
          id: string
          ip_address: string | null
          success: boolean
          user_agent: string | null
        }
        Insert: {
          client_identifier: string
          created_at?: string
          details?: Json | null
          event_type: string
          id?: string
          ip_address?: string | null
          success?: boolean
          user_agent?: string | null
        }
        Update: {
          client_identifier?: string
          created_at?: string
          details?: Json | null
          event_type?: string
          id?: string
          ip_address?: string | null
          success?: boolean
          user_agent?: string | null
        }
        Relationships: []
      }
      service_wait_times: {
        Row: {
          average_wait_time: number
          created_at: string
          day_of_week: number
          hour_of_day: number
          id: string
          service_id: string
          updated_at: string
        }
        Insert: {
          average_wait_time: number
          created_at?: string
          day_of_week: number
          hour_of_day: number
          id?: string
          service_id: string
          updated_at?: string
        }
        Update: {
          average_wait_time?: number
          created_at?: string
          day_of_week?: number
          hour_of_day?: number
          id?: string
          service_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_wait_times_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      service_translations: {
        Row: { service_id: string; location_id: string; language: string; name: string | null; description: string | null; revision: string }
        Insert: { service_id: string; location_id: string; language: string; name?: string | null; description?: string | null }
        Update: { name?: string | null; description?: string | null }
        Relationships: []
      }
      services: {
        Row: {
          created_at: string
          description: string | null
          duration: number
          id: string
          is_active: boolean | null
          location_id: string | null
          max_appointments_per_slot: number | null
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          duration: number
          id?: string
          is_active?: boolean | null
          location_id?: string | null
          max_appointments_per_slot?: number | null
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          duration?: number
          id?: string
          is_active?: boolean | null
          location_id?: string | null
          max_appointments_per_slot?: number | null
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_services_location"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "services_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_actions: {
        Row: {
          action_type: string
          can_undo: boolean | null
          created_at: string | null
          id: string
          new_data: Json | null
          old_data: Json | null
          resource_id: string
          resource_type: string
          staff_id: string
          undone_at: string | null
        }
        Insert: {
          action_type: string
          can_undo?: boolean | null
          created_at?: string | null
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          resource_id: string
          resource_type: string
          staff_id: string
          undone_at?: string | null
        }
        Update: {
          action_type?: string
          can_undo?: boolean | null
          created_at?: string | null
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          resource_id?: string
          resource_type?: string
          staff_id?: string
          undone_at?: string | null
        }
        Relationships: []
      }
      staff_audit_log: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          id: string
          ip_address: unknown
          resource_id: string | null
          resource_type: string
          staff_id: string
          user_agent: string | null
        }
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          id?: string
          ip_address?: unknown
          resource_id?: string | null
          resource_type: string
          staff_id: string
          user_agent?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          id?: string
          ip_address?: unknown
          resource_id?: string | null
          resource_type?: string
          staff_id?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_audit_log_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_audit_log_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_notification_queue: {
        Row: {
          created_at: string | null
          data: Json | null
          expires_at: string | null
          id: string
          message: string
          read: boolean | null
          staff_id: string
          title: string
          type: string
        }
        Insert: {
          created_at?: string | null
          data?: Json | null
          expires_at?: string | null
          id?: string
          message: string
          read?: boolean | null
          staff_id: string
          title: string
          type: string
        }
        Update: {
          created_at?: string | null
          data?: Json | null
          expires_at?: string | null
          id?: string
          message?: string
          read?: boolean | null
          staff_id?: string
          title?: string
          type?: string
        }
        Relationships: []
      }
      staff_notifications: {
        Row: {
          created_at: string
          id: string
          message: string
          staff_id: string
          status: string
          type: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          message: string
          staff_id: string
          status?: string
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          staff_id?: string
          status?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_notifications_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_notifications_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_questions: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          is_required: boolean
          options: Json | null
          order_index: number
          question_text: string
          question_type: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          is_required?: boolean
          options?: Json | null
          order_index?: number
          question_text: string
          question_type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          is_required?: boolean
          options?: Json | null
          order_index?: number
          question_text?: string
          question_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      survey_responses: {
        Row: {
          created_at: string
          id: string
          question_id: string
          response_value: string
          survey_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          question_id: string
          response_value: string
          survey_id: string
        }
        Update: {
          created_at?: string
          id?: string
          question_id?: string
          response_value?: string
          survey_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_responses_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "survey_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_responses_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "customer_surveys"
            referencedColumns: ["id"]
          },
        ]
      }
      system_settings: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          setting_key: string
          setting_value: Json
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          setting_key: string
          setting_value: Json
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          setting_key?: string
          setting_value?: Json
          updated_at?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role?: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_sessions: {
        Row: {
          created_at: string
          device_info: string
          expires_at: string
          id: string
          ip_address: string | null
          is_remembered: boolean
          last_active: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          device_info: string
          expires_at: string
          id?: string
          ip_address?: string | null
          is_remembered?: boolean
          last_active?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_info?: string
          expires_at?: string
          id?: string
          ip_address?: string | null
          is_remembered?: boolean
          last_active?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      voice_notifications: {
        Row: {
          appointment_id: string | null
          call_duration: number | null
          completed_at: string | null
          created_at: string
          customer_id: string
          error_message: string | null
          id: string
          max_retries: number
          message: string
          phone_number: string
          retry_count: number
          scheduled_for: string
          status: string
          updated_at: string
          voice_id: string
        }
        Insert: {
          appointment_id?: string | null
          call_duration?: number | null
          completed_at?: string | null
          created_at?: string
          customer_id: string
          error_message?: string | null
          id?: string
          max_retries?: number
          message: string
          phone_number: string
          retry_count?: number
          scheduled_for?: string
          status?: string
          updated_at?: string
          voice_id?: string
        }
        Update: {
          appointment_id?: string | null
          call_duration?: number | null
          completed_at?: string | null
          created_at?: string
          customer_id?: string
          error_message?: string | null
          id?: string
          max_retries?: number
          message?: string
          phone_number?: string
          retry_count?: number
          scheduled_for?: string
          status?: string
          updated_at?: string
          voice_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_notifications_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voice_notifications_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      user_profiles: {
        Row: {
          created_at: string | null
          email: string | null
          first_name: string | null
          id: string | null
          last_name: string | null
          phone: string | null
          role: string | null
          status: string | null
          updated_at: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      admin_calendar_offices: { Args: Record<never, never>; Returns: Json }
      admin_office_calendar: { Args: { p_office: string; p_revision: number; p_schedule: Json; p_receipt?: string | null }; Returns: Json }
      my_staff_office_ids: { Args: Record<string, never>; Returns: string[] };
      staff_take_over_visit: { Args: { p_visit: string; p_from: string; p_started: string; p_version: number }; Returns: boolean };
      queue_revision_token: { Args: { p_location?: string | null }; Returns: string };
      employee_daily_queue: {
        Args: { p_timezone: string }
        Returns: Json
      }
      staff_appointment_page: {
        Args: { p_page: number; p_name: string | null; p_service: string | null; p_status: string | null; p_from: string | null; p_until: string | null }
        Returns: Json
      }
      staff_apply_appointment_action: {
        Args: { p_id: string; p_action: string; p_expected_status: string; p_expected_time: string | null }
        Returns: boolean
      }
      staff_book_existing_customer: {
        Args: { p_id: string; p_customer: string; p_service: string; p_location: string; p_time: string; p_reason: string | null; p_notes: string | null }
        Returns: string
      }
      undo_staff_queue_transition: {
        Args: { p_action_id: string }
        Returns: boolean
      }
      staff_queue_transition: {
        Args: { p_appointment_id: string; p_action: string }
        Returns: boolean
      }
      calculate_demand_patterns: {
        Args: { target_location_id?: string; target_service_id?: string }
        Returns: Json
      }
      can_access_customer: { Args: { customer_uuid: string }; Returns: boolean }
      can_manage_appointments: { Args: never; Returns: boolean }
      check_location_capacity: {
        Args: { location_uuid: string; requested_time?: string }
        Returns: Json
      }
      generate_confirmation_number: { Args: never; Returns: string }
      generate_demand_predictions: {
        Args: { prediction_days?: number; target_location_id: string }
        Returns: Json
      }
      get_admin_dashboard_stats: { Args: never; Returns: Json }
      performance_report: {
        Args: { p_start: string; p_end: string; p_timezone: string; p_location?: string }
        Returns: Json
      }
      set_my_staff_availability: { Args: { p_status: string; p_reason?: string }; Returns: undefined }
      current_account_roles: { Args: never; Returns: string[] }
      get_current_user_role: { Args: never; Returns: string }
      get_user_role: { Args: { user_id: string }; Returns: string }
      get_users_with_roles: {
        Args: never
        Returns: {
          created_at: string
          email: string
          id: string
          last_sign_in_at: string
          role: string
        }[]
      }
      has_power_user_access: { Args: never; Returns: boolean }
      has_role: { Args: { required_role: string }; Returns: boolean }
      is_power_user: { Args: never; Returns: boolean }
      log_admin_action: {
        Args: {
          action_type: string
          new_values?: Json
          old_values?: Json
          resource_id?: string
          resource_type: string
        }
        Returns: string
      }
      update_user_role: {
        Args: { new_role: string; target_user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      appointment_status:
        | "scheduled"
        | "checked_in"
        | "in_progress"
        | "completed"
        | "cancelled"
        | "no_show"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      appointment_status: [
        "scheduled",
        "checked_in",
        "in_progress",
        "completed",
        "cancelled",
        "no_show",
      ],
    },
  },
} as const
