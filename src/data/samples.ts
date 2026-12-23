import { addDays } from '../lib/dates'
import type { Card, Deck, Snapshot } from '../types'

export const SAMPLE_NOTES_EN = `Synapse: The junction where a neuron passes a signal to another cell.

Neurotransmitter: A chemical messenger released into the synaptic cleft.

Action potential - A brief electrical impulse that travels along the axon.

Myelin: Insulating sheath that speeds conduction in many axons.

What is plasticity?
The brain's ability to reorganize connections with experience and practice.`

export const SAMPLE_NOTES_ES = `Sinapsis: Unión donde una neurona transmite una señal a otra célula.

Neurotransmisor: Mensajero químico que se libera en la hendidura sináptica.

Potencial de acción - Impulso eléctrico breve que recorre el axón.

Mielina: Vaina aislante que acelera la conducción en muchos axones.

¿Qué es la plasticidad?
La capacidad del cerebro de reorganizar sus conexiones con la experiencia y la práctica.`

function card(
  id: string,
  front: string,
  back: string,
  explanation: string,
  today: string,
  schedule?: { interval: number; repetitions: number; ease: number; dueIn: number },
): Card {
  return {
    id,
    front,
    back,
    explanation,
    ease: schedule?.ease ?? 2.5,
    interval: schedule?.interval ?? 0,
    repetitions: schedule?.repetitions ?? 0,
    due: schedule ? addDays(today, schedule.dueIn) : today,
    lapses: 0,
  }
}

function cellularDeck(today: string): Deck {
  const later = { interval: 6, repetitions: 2, ease: 2.6, dueIn: 4 }
  const laterStill = { interval: 6, repetitions: 2, ease: 2.7, dueIn: 6 }
  return {
    id: 'starter-cellular',
    title: 'Cellular respiration',
    description: 'How a eukaryotic cell releases energy from glucose, from glycolysis to ATP synthase.',
    language: 'en',
    source: 'starter',
    sourceLabel: 'Starter',
    demo: false,
    createdAt: '2026-12-01T15:00:00.000Z',
    cards: [
      card(
        'cell-1',
        'What do mitochondria do in a eukaryotic cell?',
        'They produce most of the cell’s ATP through cellular respiration.',
        'Mitochondria are the organelles where the Krebs cycle and the electron transport chain run.',
        today,
      ),
      card(
        'cell-2',
        'What is the net result of glycolysis?',
        'Two pyruvate, a net of 2 ATP, and 2 NADH, all in the cytoplasm.',
        'Glycolysis splits glucose and does not require oxygen or mitochondria.',
        today,
      ),
      card(
        'cell-3',
        'What happens to pyruvate before the Krebs cycle?',
        'It is converted to acetyl-CoA, and one CO2 is released.',
        'Pyruvate oxidation happens in the mitochondrial matrix and also produces NADH.',
        today,
      ),
      card(
        'cell-4',
        'What does the Krebs cycle release and reduce?',
        'It releases CO2 and reduces NAD+ and FAD.',
        'Each turn of the cycle oxidizes one acetyl-CoA in the mitochondrial matrix.',
        today,
      ),
      card(
        'cell-5',
        'What does the electron transport chain do with protons?',
        'It pumps them into the intermembrane space.',
        'The chain sits in the inner mitochondrial membrane and passes electrons from NADH and FADH2.',
        today,
      ),
      card(
        'cell-6',
        'How does ATP synthase make ATP?',
        'Protons flow back through it and phosphorylate ADP.',
        'This coupling of the proton gradient to ATP synthesis is chemiosmosis.',
        today,
      ),
      card(
        'cell-7',
        'Why does cellular respiration need oxygen?',
        'Oxygen is the final electron acceptor and forms water.',
        'Without oxygen the chain stops, NADH cannot be oxidized, and the Krebs cycle stalls.',
        today,
        later,
      ),
      card(
        'cell-8',
        'About how much ATP does one glucose yield in a eukaryote?',
        'About 30 to 32 ATP per glucose.',
        'The exact yield varies with shuttle systems, but it is far above glycolysis alone.',
        today,
        later,
      ),
      card(
        'cell-9',
        'What does fermentation regenerate, and what does it not produce?',
        'It regenerates NAD+ and produces no ATP beyond glycolysis.',
        'Lactic acid fermentation and alcohol fermentation keep glycolysis going without oxygen.',
        today,
        laterStill,
      ),
      card(
        'cell-10',
        'What are cristae for?',
        'They add surface area for the electron transport chain.',
        'Cristae are folds of the inner mitochondrial membrane.',
        today,
        laterStill,
      ),
    ],
  }
}

function revolutionDeck(today: string): Deck {
  const later = { interval: 6, repetitions: 2, ease: 2.6, dueIn: 4 }
  const laterStill = { interval: 6, repetitions: 2, ease: 2.7, dueIn: 6 }
  return {
    id: 'starter-revolucion',
    title: 'La Revolución francesa',
    description: 'Causas, momentos de 1789, el Terror y el cierre del Directorio.',
    language: 'es',
    source: 'starter',
    sourceLabel: 'Inicio',
    demo: false,
    createdAt: '2026-12-02T15:00:00.000Z',
    cards: [
      card(
        'rev-1',
        '¿En qué año empieza la Revolución francesa?',
        'En 1789, con los Estados Generales y la toma de la Bastilla.',
        '1789 es el año de ruptura: de la crisis fiscal se pasa a una asamblea que desafía al rey.',
        today,
      ),
      card(
        'rev-2',
        '¿Qué ocurrió el 14 de julio de 1789?',
        'Una multitud parisina tomó la Bastilla.',
        'La fortaleza era un símbolo del poder real más que una prisión llena. La fecha sigue siendo la fiesta nacional.',
        today,
      ),
      card(
        'rev-3',
        '¿Qué afirma la Declaración de 1789?',
        'Libertad, propiedad, seguridad y resistencia a la opresión.',
        'La Declaración de los Derechos del Hombre y del Ciudadano se aprobó en agosto de 1789.',
        today,
      ),
      card(
        'rev-4',
        '¿Qué presión económica empujó la crisis?',
        'Deuda del Estado, malas cosechas y un fisco que caía sobre el Tercer Estado.',
        'Los privilegiados resistían una reforma fiscal mientras el precio del pan subía.',
        today,
      ),
      card(
        'rev-5',
        '¿Quién formaba el Tercer Estado?',
        'La mayoría: burguesía, campesinos y trabajadores urbanos.',
        'Tenía poca representación política frente al clero y la nobleza.',
        today,
      ),
      card(
        'rev-6',
        '¿Qué fue el Juramento del Juego de Pelota?',
        'El 20 de junio de 1789 juraron no separarse hasta dar una constitución.',
        'Los diputados del Tercer Estado, ya como Asamblea Nacional, se reunieron en la sala de juego de pelota.',
        today,
      ),
      card(
        'rev-7',
        '¿Con qué periodo se asocia a Robespierre?',
        'Con el Terror, entre 1793 y 1794.',
        'Maximilien Robespierre fue una figura jacobina del Comité de Salvación Pública.',
        today,
        later,
      ),
      card(
        'rev-8',
        '¿Qué fue el Terror?',
        'Una represión con ejecuciones masivas en la guillotina.',
        'Lo dirigió el Comité de Salvación Pública en medio de la guerra y la rebelión interna.',
        today,
        later,
      ),
      card(
        'rev-9',
        '¿Qué cerró el golpe del 18 de brumario?',
        'El Directorio, y abrió el Consulado en 1799.',
        'Napoleón Bonaparte encabezó el golpe. El Código Napoleónico llegaría más tarde, en 1804.',
        today,
        laterStill,
      ),
      card(
        'rev-10',
        '¿Qué legado político dejó la Revolución?',
        'El fin del absolutismo y la idea de ciudadanía y derechos.',
        'No hubo un final limpio, pero la soberanía dejó de residir solo en el rey.',
        today,
        laterStill,
      ),
    ],
  }
}

export function createSeed(today: string): Snapshot {
  const yesterday = addDays(today, -1)
  return {
    settings: { language: 'en', plan: 'free' },
    progress: {
      streak: 3,
      lastStudyDate: yesterday,
      reviewsTotal: 30,
      againCount: 3,
      hardCount: 5,
      goodCount: 16,
      easyCount: 6,
      quizAttempts: [
        {
          id: 'seed-quiz-cellular',
          deckId: 'starter-cellular',
          correct: 7,
          total: 8,
          durationMs: 96_000,
          createdAt: `${yesterday}T18:00:00.000Z`,
        },
      ],
    },
    decks: [cellularDeck(today), revolutionDeck(today)],
  }
}
