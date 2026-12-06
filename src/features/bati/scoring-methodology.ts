import methodology from '../assessments/methodology.json';
import { SERVICE_CODES, type RiskClass, type ServiceCode } from './scoring-config';
import type { ScoringControl } from './scoring';

/**
 * Builds the scoring roster from the immutable methodology fixture
 * (src/features/assessments/methodology.json), so scoring always uses the same
 * 120 controls, risk classes and critical flags the assessment pages show.
 */
export function controlsFromMethodology(): ScoringControl[] {
  const codeByServiceId = new Map(methodology.services.map((s) => [s.id, s.code]));
  return methodology.controls.map((c) => {
    const code = codeByServiceId.get(c.service_id);
    if (!code || !(SERVICE_CODES as readonly string[]).includes(code)) {
      throw new Error(`Control ${c.control_id} references unknown service ${c.service_id}`);
    }
    return {
      controlId: c.control_id,
      serviceCode: code as ServiceCode,
      riskClass: c.risk_class as RiskClass,
      critical: c.critical,
    };
  });
}
