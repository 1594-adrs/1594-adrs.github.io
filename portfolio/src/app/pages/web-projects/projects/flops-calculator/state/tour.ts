import { CalculatorState } from './flops-state.model';
import { EXAMPLES } from './examples';

export interface TourStep {
  title: string;
  body: string;
  /** Id of the section to scroll to. */
  target: string;
  patch?: () => Partial<CalculatorState>;
}

const llama = EXAMPLES.find((e) => e.id === 'llama3')!;

const llamaPlan = (): Partial<CalculatorState> => ({
  mode: 'manual',
  params: 4.05e11,
  tokens: 1.56e13,
});

/** A real run end to end: Llama 3.1 405B (Grattafiori et al. 2024). */
export const TOUR: readonly TourStep[] = [
  {
    title: 'Start from the budget',
    body: 'Meta trained Llama 3.1 405B with 3.8 × 10²⁵ FLOP. Enter that budget and see what each scaling law would build with it.',
    target: 'budget',
    patch: () => ({ ...llama.patch(), mode: 'compute', compute: 3.8e25, lawId: 'llama3' }),
  },
  {
    title: 'Laws disagree, and they extrapolate',
    body: 'Meta’s own law asks for about 16T tokens, close to the 15.6T they used. Other laws ask for very different models. Every published fit stops near 10²² FLOP, so all of them are extrapolating here by more than a factor of 1,000.',
    target: 'laws',
    patch: () => ({ lawId: 'epoch2024' }),
  },
  {
    title: 'Loss and its uncertainty',
    body: 'The shaded band is the 95% interval of the Epoch replication. It widens where there is no data. Absolute losses of different laws are not comparable: their data and tokenizers differ.',
    target: 'loss',
  },
  {
    title: 'Count the architecture',
    body: '6ND only counts parameters. The detailed count adds attention over the 8,192-token context and the output head, and shows the GQA key-value cache that makes long contexts affordable.',
    target: 'architecture',
    patch: llamaPlan,
  },
  {
    title: 'Time, money, energy and the law',
    body: '16,384 H100 at 40% MFU need about 68 days of uninterrupted compute. The run crosses the EU AI Act’s 10²⁵ FLOP presumption of systemic risk.',
    target: 'run',
    patch: llamaPlan,
  },
  {
    title: 'Pay for inference too',
    body: 'The compute-optimal split of this budget, 619B parameters on 10.2T tokens, ignores serving. If the model will serve 10 trillion tokens, a smaller model trained longer (466B on 14T) reaches the same loss for 3.6% less total compute (Sardana et al. 2024). Llama went further in that direction: 405B on 15.6T.',
    target: 'demand',
    patch: () => ({ mode: 'compute', compute: 3.8e25, lawId: 'epoch2024', inferenceTokens: 1e13 }),
  },
  {
    title: 'Learning-rate schedule',
    body: 'Llama 3 405B: 8,000 warm-up steps to 8 × 10⁻⁵, cosine decay to 8 × 10⁻⁷. Published fits for the peak are labelled as fits, not laws.',
    target: 'learning-rate',
    patch: llamaPlan,
  },
];
