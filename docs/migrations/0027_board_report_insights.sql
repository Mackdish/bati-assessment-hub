-- 0027_board_report_insights.sql
--
-- Board Report content from the BATI v1.2 workbook ("BATI Board Report"). Apply after 0026.
--
-- bati_board_insights(assessment) returns, from the assessment's live records:
-- * top_priorities: the ten applicable, scored controls with the highest Priority Index,
--   computed as in the workbook's Control Engine and the platform's Linkage Monitor:
--     (4 - control score) x risk weight x sector multiplier
--     + finding severity weight (Critical 4, High 2, Medium 1)
--     + highest linked AI system risk weight (Critical 4, High 3, Moderate 2, Low 1) x 1.5
--     + number of linked incidents
--   with the control's evidence score, linked AI systems, open remediation and incidents.
-- * indicators: critical findings, critical gate flags, open remediation, evidence
--   coverage, controls assessed and overdue critical controls.
--
-- Issued Board Reports freeze this as report_data.board (the report hash covers it).

CREATE OR REPLACE FUNCTION public.bati_board_insights(_assessment_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  a public.assessments%ROWTYPE;
  multipliers jsonb := '{"Banking":{"AI-REG":1.25,"AI-GOV":1.15,"AI-MRM":1.35,"RAI":1.25,"AI-CYB":1.25,"GEN":1.1,"AGT":1.2,"VEND":1.2,"INC":1.15,"CMD":1.1},"PSP":{"AI-REG":1.3,"AI-GOV":1.15,"AI-MRM":1.2,"RAI":1.25,"AI-CYB":1.35,"GEN":1.1,"AGT":1.25,"VEND":1.3,"INC":1.2,"CMD":1.15},"DCP / Digital Lending":{"AI-REG":1.3,"AI-GOV":1.15,"AI-MRM":1.4,"RAI":1.4,"AI-CYB":1.25,"GEN":1.1,"AGT":1.15,"VEND":1.2,"INC":1.25,"CMD":1.15},"MFI":{"AI-REG":1.2,"AI-GOV":1.1,"AI-MRM":1.25,"RAI":1.3,"AI-CYB":1.2,"GEN":1.05,"AGT":1.1,"VEND":1.15,"INC":1.15,"CMD":1.1},"InsurTech":{"AI-REG":1.2,"AI-GOV":1.15,"AI-MRM":1.35,"RAI":1.35,"AI-CYB":1.25,"GEN":1.1,"AGT":1.15,"VEND":1.2,"INC":1.2,"CMD":1.1},"FinTech":{"AI-REG":1.15,"AI-GOV":1.1,"AI-MRM":1.2,"RAI":1.2,"AI-CYB":1.25,"GEN":1.1,"AGT":1.15,"VEND":1.2,"INC":1.15,"CMD":1.1},"Enterprise":{"AI-REG":1,"AI-GOV":1,"AI-MRM":1,"RAI":1,"AI-CYB":1,"GEN":1,"AGT":1,"VEND":1,"INC":1,"CMD":1}}'::jsonb;
  as_of date;
  result jsonb;
BEGIN
  SELECT * INTO a FROM public.assessments WHERE id = _assessment_id;
  IF a.id IS NULL THEN RETURN NULL; END IF;
  as_of := COALESCE(a.reference_date, current_date);

  WITH ctl AS (
    SELECT c.id, c.control_id, c.requirement, c.risk_class, c.critical,
           COALESCE(NULLIF(c.risk_weight, 0),
             CASE c.risk_class WHEN 'Critical' THEN 2 WHEN 'High' THEN 1.5 WHEN 'Low' THEN 0.75 ELSE 1 END) AS risk_weight,
           COALESCE((multipliers -> a.sector ->> s.code)::numeric, 1) AS multiplier,
           ca.score, ca.finding_severity, ca.due_date, ca.evidence_id,
           COALESCE(ca.applicability, c.applicable_status) = 'Yes' AS applicable
    FROM public.controls c
    LEFT JOIN public.assessment_services s ON s.id = c.service_id
    LEFT JOIN public.control_assessments ca ON ca.control_id = c.id AND ca.assessment_id = a.id
    WHERE c.methodology_version_id = a.methodology_version_id
  ),
  links AS (
    SELECT control_id, entity_type, entity_id FROM public.assessment_control_register_links
    WHERE assessment_id = a.id
  ),
  ai AS (   -- AI systems linked directly, or through a linked model or incident
    SELECT DISTINCT l.control_id, x.ai_id
    FROM links l
    CROSS JOIN LATERAL (
      SELECT l.entity_id AS ai_id WHERE l.entity_type = 'ai_system'
      UNION SELECT m.ai_system_id FROM public.model_registry m
        WHERE l.entity_type = 'model' AND m.id = l.entity_id AND m.ai_system_id IS NOT NULL
      UNION SELECT i.ai_system_id FROM public.incidents i
        WHERE l.entity_type = 'incident' AND i.id = l.entity_id AND i.ai_system_id IS NOT NULL) x
    JOIN public.ai_systems s ON s.id = x.ai_id AND s.organization_id = a.organization_id
  ),
  inc AS (
    SELECT DISTINCT l.control_id, l.entity_id AS incident_id FROM links l
      JOIN public.incidents i ON i.id = l.entity_id AND i.organization_id = a.organization_id
      WHERE l.entity_type = 'incident'
    UNION
    SELECT ai.control_id, i.id FROM ai JOIN public.incidents i ON i.ai_system_id = ai.ai_id
  ),
  rem AS (
    SELECT DISTINCT r.id, x.control_id, r.status FROM public.remediation_actions r
    JOIN (SELECT control_id, entity_id FROM links WHERE entity_type = 'remediation'
          UNION SELECT r2.control_id, r2.id FROM public.remediation_actions r2
            WHERE r2.organization_id = a.organization_id AND r2.control_id IS NOT NULL) x ON x.entity_id = r.id
    WHERE r.organization_id = a.organization_id
  ),
  ev AS (
    SELECT x.control_id, max(e.evidence_score) AS evidence_score
    FROM (SELECT control_id, entity_id FROM links WHERE entity_type = 'evidence'
          UNION SELECT id, evidence_id FROM ctl WHERE evidence_id IS NOT NULL
          UNION SELECT control_id, id FROM public.evidence_records WHERE assessment_id = a.id AND control_id IS NOT NULL) x
    JOIN public.evidence_records e ON e.id = x.entity_id AND e.organization_id = a.organization_id
    GROUP BY x.control_id
  ),
  scored AS (
    SELECT c.*, ev.evidence_score,
      (SELECT COALESCE(jsonb_agg(jsonb_build_object('reference', s.reference, 'title', s.title, 'risk_level', s.risk_level)
                 ORDER BY s.reference), '[]'::jsonb)
         FROM ai JOIN public.ai_systems s ON s.id = ai.ai_id WHERE ai.control_id = c.id) AS linked_ai,
      (SELECT COALESCE(max(CASE WHEN s.risk_level IN ('Critical','Tier 4 - Critical') THEN 4
                               WHEN s.risk_level IN ('High','Tier 3 - High') THEN 3
                               WHEN s.risk_level IN ('Moderate','Medium','Tier 2 - Moderate') THEN 2
                               WHEN s.risk_level IN ('Low','Tier 1 - Low') THEN 1 ELSE 0 END), 0)
         FROM ai JOIN public.ai_systems s ON s.id = ai.ai_id WHERE ai.control_id = c.id) AS ai_risk,
      (SELECT count(*) FROM inc WHERE inc.control_id = c.id) AS incidents,
      (SELECT count(*) FROM rem WHERE rem.control_id = c.id
         AND lower(COALESCE(rem.status, '')) NOT IN ('closed', 'resolved', 'completed')) AS open_remediation
    FROM ctl c LEFT JOIN ev ON ev.control_id = c.id
  ),
  ranked AS (
    SELECT s.*, round((
      (4 - s.score) * s.risk_weight * s.multiplier
      + CASE s.finding_severity WHEN 'Critical' THEN 4 WHEN 'High' THEN 2 WHEN 'Medium' THEN 1 ELSE 0 END
      + s.ai_risk * 1.5 + s.incidents)::numeric, 2) AS priority_index
    FROM scored s WHERE s.applicable AND s.score IS NOT NULL
  )
  SELECT jsonb_build_object(
    'as_of', as_of,
    'top_priorities', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'rank', rn, 'control_id', control_id, 'control', requirement, 'risk_class', risk_class,
        'score', score, 'evidence_score', evidence_score, 'linked_ai', linked_ai,
        'open_remediation', open_remediation, 'incidents', incidents, 'priority_index', priority_index) ORDER BY rn)
      FROM (SELECT r.*, row_number() OVER (ORDER BY priority_index DESC, control_id) AS rn
            FROM ranked r WHERE priority_index > 0) t WHERE rn <= 10), '[]'::jsonb),
    'indicators', jsonb_build_object(
      'critical_findings', (SELECT count(*) FROM ctl WHERE applicable AND finding_severity = 'Critical'),
      'critical_gate_flags', (SELECT count(*) FROM ctl WHERE applicable AND critical
                                AND (score = 0 OR EXISTS (SELECT 1 FROM public.control_assessments x
                                  WHERE x.assessment_id = a.id AND x.control_id = ctl.id AND x.test_result IN ('Fail','Failed')))),
      'open_remediation', (SELECT count(*) FROM public.remediation_actions r WHERE r.organization_id = a.organization_id
                             AND lower(COALESCE(r.status, '')) NOT IN ('closed', 'resolved', 'completed')),
      'applicable_controls', (SELECT count(*) FROM ctl WHERE applicable),
      'controls_assessed', (SELECT count(*) FROM ctl WHERE applicable AND score IS NOT NULL),
      'evidence_coverage', (SELECT CASE WHEN count(*) FILTER (WHERE c.applicable) = 0 THEN 0 ELSE round(100.0 *
                              count(*) FILTER (WHERE c.applicable AND ev.evidence_score IS NOT NULL)
                              / count(*) FILTER (WHERE c.applicable), 1) END
                            FROM ctl c LEFT JOIN ev ON ev.control_id = c.id),
      'overdue_critical', (SELECT count(*) FROM ctl WHERE applicable AND critical AND due_date < as_of
                             AND COALESCE(score, 0) < 4)))
  INTO result;
  RETURN result;
END $$;
REVOKE EXECUTE ON FUNCTION public.bati_board_insights(uuid) FROM PUBLIC, anon, authenticated;

-- Issued reports: Board Reports also freeze the board insights.
CREATE OR REPLACE FUNCTION public.bati_stamp_report_assurance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions' AS $$
DECLARE a public.assessments%ROWTYPE; o public.organizations%ROWTYPE; kind text;
BEGIN
  SELECT * INTO a FROM public.assessments WHERE id = NEW.assessment_id;
  SELECT * INTO o FROM public.organizations WHERE id = NEW.organization_id;
  kind := a.assurance_type;
  NEW.report_data := NEW.report_data || jsonb_build_object(
    'assurance', jsonb_build_object(
      'type', COALESCE(kind, 'self'),
      'label', CASE WHEN kind = 'independent' THEN 'Independent assessment' ELSE 'Self-assessment' END,
      'description', CASE WHEN kind = 'independent'
        THEN 'Scored by an independent Backspace AI Trust assessor.'
        ELSE 'Scored by the organisation''s own assessors, not independently assessed by Backspace AI Trust.' END),
    'client_profile', jsonb_build_object(
      'legal_name', COALESCE(o.legal_name, ''), 'trading_name', COALESCE(o.trading_name, ''),
      'regulated_entity', o.regulated_entity, 'regulators', COALESCE(o.regulators, ''),
      'head_office', COALESCE(o.head_office, ''), 'country', COALESCE(o.country, '')),
    'governance', jsonb_build_object(
      'assessment_type', COALESCE(a.assessment_type, 'Initial'),
      'prior_assessment_reference', COALESCE(a.prior_assessment_reference, ''),
      'prior_bati_score', a.prior_bati_score,
      'assessment_team', COALESCE(a.assessment_team, '{}'::jsonb),
      'scope_checklist', COALESCE(a.scope_checklist, '[]'::jsonb)));
  IF NEW.report_type = 'board_report' THEN
    NEW.report_data := NEW.report_data || jsonb_build_object('board', public.bati_board_insights(NEW.assessment_id));
  END IF;
  NEW.report_data_hash := encode(digest(convert_to(NEW.report_data::text, 'UTF8'), 'sha256'), 'hex');
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.bati_stamp_report_assurance() FROM PUBLIC, anon, authenticated;
