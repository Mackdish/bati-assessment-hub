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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      ai_systems: {
        Row: {
          ai_type: string
          business_unit: string
          created_at: string
          created_by: string | null
          description: string
          due_date: string | null
          id: string
          lifecycle_stage: string
          organization_id: string
          owner: string
          reference: string
          revision: number
          risk_level: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          ai_type?: string
          business_unit?: string
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string | null
          id?: string
          lifecycle_stage?: string
          organization_id: string
          owner?: string
          reference: string
          revision?: number
          risk_level?: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          ai_type?: string
          business_unit?: string
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string | null
          id?: string
          lifecycle_stage?: string
          organization_id?: string
          owner?: string
          reference?: string
          revision?: number
          risk_level?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_systems_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_systems_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_systems_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_assignments: {
        Row: {
          assessment_id: string
          assessor_id: string
          created_at: string
          created_by: string | null
          id: string
          is_lead: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          assessor_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_lead?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assessment_id?: string
          assessor_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_lead?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assessment_assignments_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_assignments_assessor_id_fkey"
            columns: ["assessor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_assignments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_assignments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_control_register_links: {
        Row: {
          assessment_id: string
          control_id: string
          created_at: string
          created_by: string
          entity_id: string
          entity_type: string
          id: string
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          control_id: string
          created_at?: string
          created_by: string
          entity_id: string
          entity_type: string
          id?: string
        }
        Update: {
          assessment_id?: string
          control_id?: string
          created_at?: string
          created_by?: string
          entity_id?: string
          entity_type?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_control_register_links_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_control_register_links_control_id_fkey"
            columns: ["control_id"]
            isOneToOne: false
            referencedRelation: "controls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_control_register_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_history: {
        Row: {
          action: string
          actor_id: string | null
          assessment_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          assessment_id: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          assessment_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_history_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_history_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_oas_inputs: {
        Row: {
          assessment_id: string
          component: string
          id: string
          is_override: boolean
          justification: string
          override_justification: string | null
          score: number
          set_at: string
          set_by: string
          suggested_score: number | null
          suggestion_derivation: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          component: string
          id?: string
          is_override?: boolean
          justification: string
          override_justification?: string | null
          score: number
          set_at?: string
          set_by: string
          suggested_score?: number | null
          suggestion_derivation?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          assessment_id?: string
          component?: string
          id?: string
          is_override?: boolean
          justification?: string
          override_justification?: string | null
          score?: number
          set_at?: string
          set_by?: string
          suggested_score?: number | null
          suggestion_derivation?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_oas_inputs_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_oas_inputs_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_release_events: {
        Row: {
          actor_id: string | null
          assessment_id: string
          created_at: string
          details: NonNullable<Json>
          event_type: string
          id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          assessment_id: string
          created_at?: string
          details?: NonNullable<Json>
          event_type: string
          id?: string
          reason: string
        }
        Update: {
          actor_id?: string | null
          assessment_id?: string
          created_at?: string
          details?: NonNullable<Json>
          event_type?: string
          id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_release_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_release_events_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_release_signoffs: {
        Row: {
          assessment_id: string
          attestation_text: string
          id: string
          invalidated_at: string | null
          invalidated_by: string | null
          invalidation_reason: string | null
          result_snapshot: NonNullable<Json>
          score_run_id: string
          signed_at: string
          signer_id: string
          signer_role: string
          signoff_type: string
          snapshot_hash: string
          source_revision: number
          status: string
          step_order: number
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          attestation_text: string
          id?: string
          invalidated_at?: string | null
          invalidated_by?: string | null
          invalidation_reason?: string | null
          result_snapshot: NonNullable<Json>
          score_run_id: string
          signed_at?: string
          signer_id: string
          signer_role: string
          signoff_type: string
          snapshot_hash: string
          source_revision: number
          status?: string
          step_order: number
        }
        Update: {
          assessment_id?: string
          attestation_text?: string
          id?: string
          invalidated_at?: string | null
          invalidated_by?: string | null
          invalidation_reason?: string | null
          result_snapshot?: NonNullable<Json>
          score_run_id?: string
          signed_at?: string
          signer_id?: string
          signer_role?: string
          signoff_type?: string
          snapshot_hash?: string
          source_revision?: number
          status?: string
          step_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "assessment_release_signoffs_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_release_signoffs_invalidated_by_fkey"
            columns: ["invalidated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_release_signoffs_score_run_id_fkey"
            columns: ["score_run_id"]
            isOneToOne: false
            referencedRelation: "assessment_score_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_release_signoffs_signer_id_fkey"
            columns: ["signer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_release_states: {
        Row: {
          assessment_id: string
          evaluated_at: string
          evaluated_by: string | null
          evidence_coverage: number
          release_status: string
          snapshot_hash: string | null
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          evaluated_at?: string
          evaluated_by?: string | null
          evidence_coverage?: number
          release_status?: string
          snapshot_hash?: string | null
        }
        Update: {
          assessment_id?: string
          evaluated_at?: string
          evaluated_by?: string | null
          evidence_coverage?: number
          release_status?: string
          snapshot_hash?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assessment_release_states_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: true
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_release_states_evaluated_by_fkey"
            columns: ["evaluated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_score_recompute_queue: {
        Row: {
          assessment_id: string
          reason: string
          requested_at: string
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          reason?: string
          requested_at?: string
        }
        Update: {
          assessment_id?: string
          reason?: string
          requested_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_score_recompute_queue_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: true
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_score_runs: {
        Row: {
          assessment_id: string
          blockers: NonNullable<Json>
          ces: number
          completeness: NonNullable<Json>
          computed_at: string
          computed_by: string
          confidence: number
          confidence_level: string
          critical_incidents: NonNullable<Json>
          dimension_scores: NonNullable<Json>
          eas: number
          final_score: number
          gate_cap: number
          gate_controls: NonNullable<Json>
          gate_reason: string | null
          id: string
          methodology_version_id: string
          oas: number
          raw_score: number
          service_scores: NonNullable<Json>
          source_revision: number
          trust_gap: number
          trust_level: string
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          blockers?: NonNullable<Json>
          ces: number
          completeness: NonNullable<Json>
          computed_at?: string
          computed_by: string
          confidence: number
          confidence_level: string
          critical_incidents?: NonNullable<Json>
          dimension_scores: NonNullable<Json>
          eas: number
          final_score: number
          gate_cap: number
          gate_controls?: NonNullable<Json>
          gate_reason?: string | null
          id?: string
          methodology_version_id: string
          oas: number
          raw_score: number
          service_scores: NonNullable<Json>
          source_revision: number
          trust_gap: number
          trust_level: string
        }
        Update: {
          assessment_id?: string
          blockers?: NonNullable<Json>
          ces?: number
          completeness?: NonNullable<Json>
          computed_at?: string
          computed_by?: string
          confidence?: number
          confidence_level?: string
          critical_incidents?: NonNullable<Json>
          dimension_scores?: NonNullable<Json>
          eas?: number
          final_score?: number
          gate_cap?: number
          gate_controls?: NonNullable<Json>
          gate_reason?: string | null
          id?: string
          methodology_version_id?: string
          oas?: number
          raw_score?: number
          service_scores?: NonNullable<Json>
          source_revision?: number
          trust_gap?: number
          trust_level?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_score_runs_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_score_runs_computed_by_fkey"
            columns: ["computed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_score_runs_methodology_version_id_fkey"
            columns: ["methodology_version_id"]
            isOneToOne: false
            referencedRelation: "methodology_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_services: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          id: string
          methodology_version_id: string
          name: string
          position: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          id?: string
          methodology_version_id: string
          name: string
          position: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          methodology_version_id?: string
          name?: string
          position?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assessment_services_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_services_methodology_version_id_fkey"
            columns: ["methodology_version_id"]
            isOneToOne: false
            referencedRelation: "methodology_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_services_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assessments: {
        Row: {
          assessment_version: number
          ces: number | null
          created_at: string
          created_by: string | null
          due_at: string | null
          duplicate_authorized: boolean
          duplicate_reason: string
          eas: number | null
          end_date: string | null
          id: string
          is_demo: boolean
          latest_score_run_id: string | null
          lifecycle_status: string
          methodology_version_id: string | null
          oas: number | null
          organization_id: string
          paused: boolean
          period: string
          priority: string
          progress: number
          reference: string
          reference_date: string
          scope: string
          score_input_revision: number
          sector: string
          sector_original_value: string | null
          start_date: string | null
          status: string
          testing_reliability: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          assessment_version?: number
          ces?: number | null
          created_at?: string
          created_by?: string | null
          due_at?: string | null
          duplicate_authorized?: boolean
          duplicate_reason?: string
          eas?: number | null
          end_date?: string | null
          id?: string
          is_demo?: boolean
          latest_score_run_id?: string | null
          lifecycle_status?: string
          methodology_version_id?: string | null
          oas?: number | null
          organization_id: string
          paused?: boolean
          period?: string
          priority?: string
          progress?: number
          reference: string
          reference_date?: string
          scope?: string
          score_input_revision?: number
          sector?: string
          sector_original_value?: string | null
          start_date?: string | null
          status?: string
          testing_reliability?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assessment_version?: number
          ces?: number | null
          created_at?: string
          created_by?: string | null
          due_at?: string | null
          duplicate_authorized?: boolean
          duplicate_reason?: string
          eas?: number | null
          end_date?: string | null
          id?: string
          is_demo?: boolean
          latest_score_run_id?: string | null
          lifecycle_status?: string
          methodology_version_id?: string | null
          oas?: number | null
          organization_id?: string
          paused?: boolean
          period?: string
          priority?: string
          progress?: number
          reference?: string
          reference_date?: string
          scope?: string
          score_input_revision?: number
          sector?: string
          sector_original_value?: string | null
          start_date?: string | null
          status?: string
          testing_reliability?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assessments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_latest_score_run_id_fkey"
            columns: ["latest_score_run_id"]
            isOneToOne: false
            referencedRelation: "assessment_score_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_methodology_version_id_fkey"
            columns: ["methodology_version_id"]
            isOneToOne: false
            referencedRelation: "methodology_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: string
          organization_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: string
          organization_id?: string | null
          updated_at?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: string
          organization_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      bati_certifications: {
        Row: {
          certificate_reference: string
          created_at: string
          created_by: string | null
          expiry_date: string | null
          framework: string
          id: string
          issue_date: string | null
          notes: string
          organization_id: string
          reference: string
          report_snapshot_id: string | null
          revision: number
          scope: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          certificate_reference?: string
          created_at?: string
          created_by?: string | null
          expiry_date?: string | null
          framework?: string
          id?: string
          issue_date?: string | null
          notes?: string
          organization_id: string
          reference: string
          report_snapshot_id?: string | null
          revision?: number
          scope?: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          certificate_reference?: string
          created_at?: string
          created_by?: string | null
          expiry_date?: string | null
          framework?: string
          id?: string
          issue_date?: string | null
          notes?: string
          organization_id?: string
          reference?: string
          report_snapshot_id?: string | null
          revision?: number
          scope?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bati_certifications_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bati_certifications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bati_certifications_report_snapshot_id_fkey"
            columns: ["report_snapshot_id"]
            isOneToOne: false
            referencedRelation: "bati_report_snapshots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bati_certifications_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bati_report_snapshots: {
        Row: {
          created_at: string
          created_by: string | null
          generated_at: string
          id: string
          organization_id: string
          period_end: string | null
          period_start: string | null
          reference: string
          report_type: string
          revision: number
          snapshot: NonNullable<Json>
          status: string
          summary: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          generated_at?: string
          id?: string
          organization_id: string
          period_end?: string | null
          period_start?: string | null
          reference: string
          report_type?: string
          revision?: number
          snapshot?: NonNullable<Json>
          status?: string
          summary?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          generated_at?: string
          id?: string
          organization_id?: string
          period_end?: string | null
          period_start?: string | null
          reference?: string
          report_type?: string
          revision?: number
          snapshot?: NonNullable<Json>
          status?: string
          summary?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bati_report_snapshots_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bati_report_snapshots_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bati_report_snapshots_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      control_assessments: {
        Row: {
          applicability: string
          assessment_id: string
          assessment_version: number
          assessor_notes: string
          control_id: string
          control_owner: string
          created_at: string
          created_by: string | null
          due_date: string | null
          evidence_id: string | null
          evidence_reference_legacy: string | null
          finding_severity: string
          id: string
          methodology_version_id: string
          revision: number
          score: number | null
          test_result: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          applicability?: string
          assessment_id: string
          assessment_version?: number
          assessor_notes?: string
          control_id: string
          control_owner?: string
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          evidence_id?: string | null
          evidence_reference_legacy?: string | null
          finding_severity?: string
          id?: string
          methodology_version_id: string
          revision?: number
          score?: number | null
          test_result?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          applicability?: string
          assessment_id?: string
          assessment_version?: number
          assessor_notes?: string
          control_id?: string
          control_owner?: string
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          evidence_id?: string | null
          evidence_reference_legacy?: string | null
          finding_severity?: string
          id?: string
          methodology_version_id?: string
          revision?: number
          score?: number | null
          test_result?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "control_assessments_assessment_id_methodology_version_id_fkey"
            columns: ["assessment_id", "methodology_version_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id", "methodology_version_id"]
          },
          {
            foreignKeyName: "control_assessments_control_id_methodology_version_id_fkey"
            columns: ["control_id", "methodology_version_id"]
            isOneToOne: false
            referencedRelation: "controls"
            referencedColumns: ["id", "methodology_version_id"]
          },
          {
            foreignKeyName: "control_assessments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "control_assessments_evidence_id_fkey"
            columns: ["evidence_id"]
            isOneToOne: false
            referencedRelation: "evidence_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "control_assessments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      controls: {
        Row: {
          applicable_status: string
          control_area: string
          control_id: string
          created_at: string
          created_by: string | null
          critical: boolean
          frequency: string
          id: string
          methodology_version_id: string
          minimum_evidence: string
          position: number
          requirement: string
          risk_class: string
          risk_weight: number
          service_id: string
          trust_dimension: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          applicable_status: string
          control_area: string
          control_id: string
          created_at?: string
          created_by?: string | null
          critical: boolean
          frequency: string
          id?: string
          methodology_version_id: string
          minimum_evidence: string
          position: number
          requirement: string
          risk_class: string
          risk_weight: number
          service_id: string
          trust_dimension: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          applicable_status?: string
          control_area?: string
          control_id?: string
          created_at?: string
          created_by?: string | null
          critical?: boolean
          frequency?: string
          id?: string
          methodology_version_id?: string
          minimum_evidence?: string
          position?: number
          requirement?: string
          risk_class?: string
          risk_weight?: number
          service_id?: string
          trust_dimension?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "controls_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "controls_methodology_version_id_fkey"
            columns: ["methodology_version_id"]
            isOneToOne: false
            referencedRelation: "methodology_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "controls_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "assessment_services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "controls_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      evidence_records: {
        Row: {
          assessment_id: string | null
          control_id: string | null
          created_at: string
          created_by: string | null
          description: string
          due_date: string | null
          evidence_score: number | null
          file_name: string
          file_path: string
          file_size: number | null
          id: string
          mime_type: string
          organization_id: string
          owner: string
          reference: string
          review_date: string | null
          revision: number
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          assessment_id?: string | null
          control_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string | null
          evidence_score?: number | null
          file_name?: string
          file_path?: string
          file_size?: number | null
          id?: string
          mime_type?: string
          organization_id: string
          owner?: string
          reference: string
          review_date?: string | null
          revision?: number
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assessment_id?: string | null
          control_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string | null
          evidence_score?: number | null
          file_name?: string
          file_path?: string
          file_size?: number | null
          id?: string
          mime_type?: string
          organization_id?: string
          owner?: string
          reference?: string
          review_date?: string | null
          revision?: number
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "evidence_records_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_records_control_id_fkey"
            columns: ["control_id"]
            isOneToOne: false
            referencedRelation: "controls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_records_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_records_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evidence_records_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      incidents: {
        Row: {
          ai_system_id: string | null
          closed_at: string | null
          containment_deadline: string | null
          created_at: string
          created_by: string | null
          description: string
          due_date: string | null
          id: string
          occurred_at: string | null
          organization_id: string
          owner: string
          reference: string
          resolution: string
          revision: number
          risk_level: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          ai_system_id?: string | null
          closed_at?: string | null
          containment_deadline?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string | null
          id?: string
          occurred_at?: string | null
          organization_id: string
          owner?: string
          reference: string
          resolution?: string
          revision?: number
          risk_level?: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          ai_system_id?: string | null
          closed_at?: string | null
          containment_deadline?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string | null
          id?: string
          occurred_at?: string | null
          organization_id?: string
          owner?: string
          reference?: string
          resolution?: string
          revision?: number
          risk_level?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "incidents_ai_system_id_fkey"
            columns: ["ai_system_id"]
            isOneToOne: false
            referencedRelation: "ai_systems"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      methodology_versions: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          source_file: string
          source_sha256: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          source_file: string
          source_sha256: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          source_file?: string
          source_sha256?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "methodology_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "methodology_versions_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      model_registry: {
        Row: {
          ai_system_id: string | null
          created_at: string
          created_by: string | null
          due_date: string | null
          id: string
          model_type: string
          monitoring_status: string | null
          organization_id: string
          owner: string
          provider: string
          reference: string
          revision: number
          risk_level: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
          validation_notes: string
          version: string
        }
        ComputedFields: never
        Insert: {
          ai_system_id?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          model_type?: string
          monitoring_status?: string | null
          organization_id: string
          owner?: string
          provider?: string
          reference: string
          revision?: number
          risk_level?: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
          validation_notes?: string
          version?: string
        }
        Update: {
          ai_system_id?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          model_type?: string
          monitoring_status?: string | null
          organization_id?: string
          owner?: string
          provider?: string
          reference?: string
          revision?: number
          risk_level?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          validation_notes?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "model_registry_ai_system_id_fkey"
            columns: ["ai_system_id"]
            isOneToOne: false
            referencedRelation: "ai_systems"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "model_registry_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "model_registry_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "model_registry_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_members: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          role_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          role_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          role_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_members_role_id_fkey"
            columns: ["organization_id", "role_id"]
            isOneToOne: false
            referencedRelation: "organization_roles"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "organization_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_roles: {
        Row: {
          created_at: string
          created_by: string | null
          description: string
          id: string
          is_active: boolean
          is_system: boolean
          name: string
          organization_id: string
          permissions: string[]
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          is_active?: boolean
          is_system?: boolean
          name: string
          organization_id: string
          permissions?: string[]
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          is_active?: boolean
          is_system?: boolean
          name?: string
          organization_id?: string
          permissions?: string[]
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_roles_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_roles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          country: string
          created_at: string
          id: string
          is_demo: boolean
          name: string
          sector: string
          sector_original_value: string | null
          self_service_creator_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          country?: string
          created_at?: string
          id?: string
          is_demo?: boolean
          name: string
          sector: string
          sector_original_value?: string | null
          self_service_creator_id?: string | null
          updated_at?: string
        }
        Update: {
          country?: string
          created_at?: string
          id?: string
          is_demo?: boolean
          name?: string
          sector?: string
          sector_original_value?: string | null
          self_service_creator_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organizations_self_service_creator_id_fkey"
            columns: ["self_service_creator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_settings: {
        Row: {
          description: string
          key: string
          updated_at: string
          updated_by: string | null
          value: string
        }
        ComputedFields: never
        Insert: {
          description?: string
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: string
        }
        Update: {
          description?: string
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      regulatory_mappings: {
        Row: {
          control_id: string | null
          created_at: string
          created_by: string | null
          due_date: string | null
          id: string
          jurisdiction: string
          notes: string
          obligation: string
          organization_id: string
          owner: string
          reference: string
          revision: number
          risk_level: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          control_id?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          jurisdiction?: string
          notes?: string
          obligation?: string
          organization_id: string
          owner?: string
          reference: string
          revision?: number
          risk_level?: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          control_id?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          jurisdiction?: string
          notes?: string
          obligation?: string
          organization_id?: string
          owner?: string
          reference?: string
          revision?: number
          risk_level?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "regulatory_mappings_control_id_fkey"
            columns: ["control_id"]
            isOneToOne: false
            referencedRelation: "controls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "regulatory_mappings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "regulatory_mappings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "regulatory_mappings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      remediation_actions: {
        Row: {
          closed_at: string | null
          closure_evidence: string | null
          control_id: string | null
          created_at: string
          created_by: string | null
          description: string
          due_date: string | null
          id: string
          incident_id: string | null
          organization_id: string
          owner: string
          reference: string
          resolution_notes: string
          revision: number
          risk_level: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          closure_evidence?: string | null
          control_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string | null
          id?: string
          incident_id?: string | null
          organization_id: string
          owner?: string
          reference: string
          resolution_notes?: string
          revision?: number
          risk_level?: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          closed_at?: string | null
          closure_evidence?: string | null
          control_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string | null
          id?: string
          incident_id?: string | null
          organization_id?: string
          owner?: string
          reference?: string
          resolution_notes?: string
          revision?: number
          risk_level?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "remediation_actions_control_id_fkey"
            columns: ["control_id"]
            isOneToOne: false
            referencedRelation: "controls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "remediation_actions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "remediation_actions_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "incidents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "remediation_actions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "remediation_actions_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          organization_id: string | null
          role: Database["public"]["Enums"]["app_role"]
          role_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          organization_id?: string | null
          role: Database["public"]["Enums"]["app_role"]
          role_id?: string | null
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          organization_id?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          role_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_invitations_role_id_fkey"
            columns: ["organization_id", "role_id"]
            isOneToOne: false
            referencedRelation: "organization_roles"
            referencedColumns: ["organization_id", "id"]
          },
        ]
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
      vendors: {
        Row: {
          contact_email: string
          contract_end_date: string | null
          created_at: string
          created_by: string | null
          due_date: string | null
          id: string
          organization_id: string
          owner: string
          reference: string
          revision: number
          risk_level: string
          service_description: string
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          contact_email?: string
          contract_end_date?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          organization_id: string
          owner?: string
          reference: string
          revision?: number
          risk_level?: string
          service_description?: string
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          contact_email?: string
          contract_end_date?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          organization_id?: string
          owner?: string
          reference?: string
          revision?: number
          risk_level?: string
          service_description?: string
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendors_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_organisation_invitation: {
        Args: { _invitation_id: string }
        Returns: string
      }
      bati_assessment_result_snapshot: {
        Args: { _assessment_id: string }
        Returns: Json
      }
      can_evaluate_assessment: { Args: { _id: string }; Returns: boolean }
      can_manage_org_records: { Args: { _org: string }; Returns: boolean }
      can_read_assessment: { Args: { _id: string }; Returns: boolean }
      can_read_org: { Args: { _org: string }; Returns: boolean }
      clear_bati_current_score: {
        Args: { _assessment_id: string; _source_revision: number }
        Returns: undefined
      }
      create_bati_organisation: {
        Args: {
          _country: string
          _name: string
          _request_id: string
          _sector: string
        }
        Returns: string
      }
      create_organisation_role: {
        Args: {
          _description: string
          _name: string
          _organization_id: string
          _permissions: string[]
          _slug: string
        }
        Returns: string
      }
      get_bati_assessment_release_gate: {
        Args: { _assessment_id: string }
        Returns: Json
      }
      get_organisation_admin_data: {
        Args: { _organization_id: string }
        Returns: Json
      }
      has_org_permission: {
        Args: { _org: string; _permission: string; _user?: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_workspace_access: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_assigned: { Args: { _assessment: string }; Returns: boolean }
      is_member: { Args: { _org: string }; Returns: boolean }
      is_org_admin: { Args: { _org: string; _user?: string }; Returns: boolean }
      link_bati_register_record_to_control: {
        Args: {
          _assessment_id: string
          _control_id: string
          _entity_id: string
          _entity_type: string
        }
        Returns: undefined
      }
      list_due_bati_score_recomputes: {
        Args: Record<PropertyKey, never>
        Returns: {
          assessment_id: string
        }[]
      }
      manage_bati_assessment: { Args: { payload: Json }; Returns: string }
      persist_bati_score_run: {
        Args: { _assessment_id: string; _payload: Json }
        Returns: string
      }
      remove_organisation_member: {
        Args: { _organization_id: string; _user_id: string }
        Returns: undefined
      }
      save_bati_evaluation: {
        Args: { payload: Json }
        Returns: {
          applicability: string
          assessment_id: string
          assessment_version: number
          assessor_notes: string
          control_id: string
          control_owner: string
          created_at: string
          created_by: string | null
          due_date: string | null
          evidence_id: string | null
          evidence_reference_legacy: string | null
          finding_severity: string
          id: string
          methodology_version_id: string
          revision: number
          score: number | null
          test_result: string
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "control_assessments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_bati_operational_scoring_inputs: {
        Args: {
          _assessment_id: string
          _components: Json
          _testing_reliability: number
        }
        Returns: undefined
      }
      save_bati_scoring_inputs: {
        Args: {
          _assessment_id: string
          _components: Json
          _testing_reliability: number
        }
        Returns: undefined
      }
      set_organisation_member_role: {
        Args: { _organization_id: string; _role_id: string; _user_id: string }
        Returns: undefined
      }
      sign_bati_assessment_release: {
        Args: {
          _assessment_id: string
          _attestation_text: string
          _signoff_type: string
        }
        Returns: string
      }
    }
    Enums: {
      app_role: "super_admin" | "assessor" | "client"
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
      app_role: ["super_admin", "assessor", "client"],
    },
  },
} as const
