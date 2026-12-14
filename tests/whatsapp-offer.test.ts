import { describe, it, expect } from 'vitest';
import {
  WHATSAPP_OFFER_COPY,
  WHATSAPP_CARD_COPY,
  WHATSAPP_CHECKER_PROMPT_COPY,
} from '../lib/whatsapp/offer-copy';
import { SUPPORTED_LANGUAGES } from '../lib/translations';

describe('WhatsApp Offer Popup Copy and Configuration', () => {
  it('defines offer copy for all supported languages with accessible close label', () => {
    for (const { code } of SUPPORTED_LANGUAGES) {
      const copy = WHATSAPP_OFFER_COPY[code];
      expect(copy, `Missing WhatsApp offer copy for ${code}`).toBeDefined();
      expect(copy.close).toBeTruthy();
      expect(copy.title).toBeTruthy();
      expect(copy.cta).toBeTruthy();
      expect(copy.dismiss).toBeTruthy();
      expect(copy.eyebrow).toBeTruthy();
      expect(copy.offerBadge).toBeTruthy();
      expect(copy.offerPrice).toBe('₹50');
      expect(copy.offerOriginalPrice).toBe('₹199');
      expect(copy.offerPeriod).toBeTruthy();
    }
  });

  it('provides a descriptive aria-label for the close button in each language', () => {
    expect(WHATSAPP_OFFER_COPY.en.close).toBe('Close subscription offer');
    expect(WHATSAPP_OFFER_COPY.ml.close).toBeTruthy();
    expect(WHATSAPP_OFFER_COPY.ta.close).toBeTruthy();
    expect(WHATSAPP_OFFER_COPY.hi.close).toBeTruthy();
  });

  it('defines inline WhatsApp alert card copy for all supported languages without plan prices', () => {
    for (const { code } of SUPPORTED_LANGUAGES) {
      const card = WHATSAPP_CARD_COPY[code];
      expect(card, `Missing WhatsApp alert card copy for ${code}`).toBeDefined();
      expect(card.eyebrow).toBeTruthy();
      expect(card.title).toBeTruthy();
      expect(card.description).toBeTruthy();
      expect(card.cta).toBeTruthy();
      expect(card.note).toBeTruthy();

      // Inline promotional cards must never display prices (prices belong on checkout)
      expect(card.title).not.toMatch(/[₹$]|rupee|rs/i);
      expect(card.description).not.toMatch(/[₹$]|rupee|rs/i);
      expect(card.cta).not.toMatch(/[₹$]|rupee|rs/i);
    }
  });

  it('defines contextual ticket-checker prompt copy for all supported languages without plan prices', () => {
    for (const { code } of SUPPORTED_LANGUAGES) {
      const prompt = WHATSAPP_CHECKER_PROMPT_COPY[code];
      expect(prompt, `Missing WhatsApp checker prompt copy for ${code}`).toBeDefined();
      expect(prompt.eyebrow).toBeTruthy();
      expect(prompt.title).toBeTruthy();
      expect(prompt.description).toBeTruthy();
      expect(prompt.cta).toBeTruthy();
      expect(prompt.note).toBeTruthy();

      expect(prompt.title).not.toMatch(/[₹$]|rupee|rs/i);
      expect(prompt.description).not.toMatch(/[₹$]|rupee|rs/i);
      expect(prompt.cta).not.toMatch(/[₹$]|rupee|rs/i);
    }
  });
});
