import type { SuperlativeId } from '@foto-roulette/shared';

/** An award's value as shown on the TV, in Danish. */
export function formatSuperlativeValue(id: SuperlativeId, value: number): string {
  switch (id) {
    case 'lightning':
      return `${Math.round(value)} ms i gennemsnit`;
    case 'unstoppable':
      return `${Math.round(value)} i træk`;
    case 'master_detective':
    case 'most_mysterious':
      return `${Math.round(value)} %`;
  }
}
