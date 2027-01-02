// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { VoidElement } from '../../src/base.js';
import { VoidStepper } from '../../src/components/stepper.js';

describe('VoidStepper', () => {
  it('extends VoidElement', () => {
    expect(Object.getPrototypeOf(VoidStepper)).toBe(VoidElement);
  });

  it('registers as void-stepper custom element', () => {
    expect(customElements.get('void-stepper')).toBe(VoidStepper);
  });

  describe('default properties', () => {
    let el: VoidStepper;

    beforeEach(() => {
      el = document.createElement('void-stepper') as VoidStepper;
    });

    it('defaults value to 0', () => {
      expect(el.value).toBe(0);
    });

    it('defaults steps to empty string', () => {
      expect(el.steps).toBe('');
    });
  });

  describe('ARIA', () => {
    let el: VoidStepper;

    beforeEach(() => {
      el = document.createElement('void-stepper') as VoidStepper;
      document.body.appendChild(el);
    });

    it('is a list, not a navigation landmark', () => {
      expect(el.getAttribute('role')).toBe('list');
    });

    it('has no navigation landmark', async () => {
      el.steps = 'A,B';
      await el.updateComplete;
      expect(el.querySelector('nav, [role="navigation"]')).toBeNull();
      expect(el.getAttribute('role')).not.toBe('navigation');
    });

    it('makes each step a list item and hides the connectors', async () => {
      el.steps = 'A,B,C';
      await el.updateComplete;
      const steps = el.querySelectorAll('.void-stepper-step');
      expect([...steps].every((s) => s.getAttribute('role') === 'listitem')).toBe(true);
      expect(el.querySelector('.void-stepper-connector')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('sets aria-label="Progress" on connect', () => {
      expect(el.getAttribute('aria-label')).toBe('Progress');
    });
  });

  describe('rendering', () => {
    let el: VoidStepper;

    beforeEach(async () => {
      el = document.createElement('void-stepper') as VoidStepper;
      el.steps = 'A,B,C';
      el.value = 1;
      document.body.appendChild(el);
      await el.updateComplete;
    });

    it('renders correct number of step items', () => {
      expect(el.querySelectorAll('.void-stepper-step').length).toBe(3);
    });

    it('renders correct number of connectors', () => {
      expect(el.querySelectorAll('.void-stepper-connector').length).toBe(2);
    });

    it('marks completed steps with data-state="completed"', () => {
      const steps = el.querySelectorAll('.void-stepper-step');
      expect(steps[0].getAttribute('data-state')).toBe('completed');
    });

    it('marks active step with data-state="active"', () => {
      const steps = el.querySelectorAll('.void-stepper-step');
      expect(steps[1].getAttribute('data-state')).toBe('active');
    });

    it('marks upcoming steps with data-state="upcoming"', () => {
      const steps = el.querySelectorAll('.void-stepper-step');
      expect(steps[2].getAttribute('data-state')).toBe('upcoming');
    });

    it('sets aria-current="step" on active step element', () => {
      const steps = el.querySelectorAll('.void-stepper-step');
      expect(steps[1].getAttribute('aria-current')).toBe('step');
    });

    it('does not set aria-current on non-active steps', () => {
      const steps = el.querySelectorAll('.void-stepper-step');
      expect(steps[0].hasAttribute('aria-current')).toBe(false);
      expect(steps[2].hasAttribute('aria-current')).toBe(false);
    });
  });

  describe('value changes', () => {
    it('updates step states when value changes', async () => {
      const el = document.createElement('void-stepper') as VoidStepper;
      el.steps = 'A,B,C';
      el.value = 0;
      document.body.appendChild(el);
      await el.updateComplete;

      el.value = 2;
      await el.updateComplete;

      const steps = el.querySelectorAll('.void-stepper-step');
      expect(steps[0].getAttribute('data-state')).toBe('completed');
      expect(steps[1].getAttribute('data-state')).toBe('completed');
      expect(steps[2].getAttribute('data-state')).toBe('active');
    });
  });

  describe('a finished step', () => {
    for (const variant of ['default', 'bar'] as const) {
      it(`is said in words (${variant})`, async () => {
        const el = document.createElement('void-stepper') as VoidStepper;
        el.variant = variant;
        el.steps = 'A,B,C';
        el.value = 2;
        document.body.appendChild(el);
        await el.updateComplete;
        const said = [...el.querySelectorAll('.void-stepper-step')].map((s) => s.querySelector('.void-stepper-status')?.textContent);
        expect(said).toEqual(['Completed', 'Completed', undefined]);
      });
    }
  });

  describe('variant="bar"', () => {
    it('draws a hidden bar and the name in each list item, and no circles or lines', async () => {
      const el = document.createElement('void-stepper') as VoidStepper;
      el.setAttribute('variant', 'bar');
      el.steps = 'A,B,C';
      el.value = 1;
      document.body.appendChild(el);
      await el.updateComplete;
      const steps = [...el.querySelectorAll('.void-stepper-step')];
      expect(steps.map((s) => s.getAttribute('role'))).toEqual(['listitem', 'listitem', 'listitem']);
      expect(steps.map((s) => s.getAttribute('aria-current'))).toEqual([null, 'step', null]);
      expect(steps.every((s) => s.querySelector('.void-stepper-bar')?.getAttribute('aria-hidden') === 'true')).toBe(true);
      expect(el.querySelector('.void-stepper-circle, .void-stepper-connector')).toBeNull();
    });
  });

  describe('steps parsing', () => {
    const names = async (steps: string | string[]) => {
      const el = document.createElement('void-stepper') as VoidStepper;
      if (Array.isArray(steps)) el.steps = steps;
      else el.setAttribute('steps', steps);
      document.body.appendChild(el);
      await el.updateComplete;
      return { el, names: [...el.querySelectorAll('.void-stepper-label')].map((l) => l.textContent) };
    };

    it('takes a JSON array, so that a name may hold a comma', async () => {
      const { el, names: drawn } = await names('["Packed, labelled", " Sent "]');
      expect(drawn).toEqual(['Packed, labelled', 'Sent']);
      expect(el.getAttribute('steps')).toBe('["Packed, labelled", " Sent "]');
    });

    it('takes an array as the property, and reflects it as JSON', async () => {
      const { el, names: drawn } = await names(['Packed, labelled', 'Sent']);
      expect(drawn).toEqual(['Packed, labelled', 'Sent']);
      expect(el.getAttribute('steps')).toBe('["Packed, labelled","Sent"]');
    });

    it('splits text that only starts with a bracket at its commas', async () => {
      expect((await names('[Draft], Sent')).names).toEqual(['[Draft]', 'Sent']);
    });

    it('draws nothing when the attribute is removed', async () => {
      const { el } = await names('A,B');
      el.removeAttribute('steps');
      await el.updateComplete;
      expect(el.querySelectorAll('.void-stepper-step').length).toBe(0);
    });

    it('renders no steps when steps is empty string', async () => {
      const el = document.createElement('void-stepper') as VoidStepper;
      el.steps = '';
      document.body.appendChild(el);
      await el.updateComplete;

      expect(el.querySelectorAll('.void-stepper-step').length).toBe(0);
    });

    it('trims whitespace from step labels', async () => {
      const el = document.createElement('void-stepper') as VoidStepper;
      el.steps = 'A , B , C';
      document.body.appendChild(el);
      await el.updateComplete;

      const labels = el.querySelectorAll('.void-stepper-label');
      expect(labels[0].textContent).toBe('A');
      expect(labels[1].textContent).toBe('B');
      expect(labels[2].textContent).toBe('C');
    });
  });
});
