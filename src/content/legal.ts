/**
 * Module overview: Legal and policy content displayed by the application. Keep wording aligned with the current product terms and privacy practices.
 */

import type { Locale } from '../types'

export interface LegalSection {
  heading: string
  body: string
}

export interface LegalDoc {
  title: string
  updated: string
  sections: LegalSection[]
}

const docs: Record<'terms' | 'privacy' | 'refunds', Record<Locale, LegalDoc>> = {
  terms: {
    en: {
      title: 'Terms of Service',
      updated: 'December 27, 2026',
      sections: [
        {
          heading: 'The service',
          body: 'Lumen turns notes you provide into an exam simulator, a study guide, missed-question drills, flashcards, and a review queue. You keep the rights to your notes. You give Lumen permission to process that text so it can build study sets for you.',
        },
        {
          heading: 'Accounts',
          body: 'You can study as a guest on this device. An account saves decks to the server tied to your email. You are responsible for the password and for activity under your account.',
        },
        {
          heading: 'Acceptable use',
          body: 'Do not upload material you have no right to use, try to break the service, or overload generation. Free and Pro plans have deck, length, and monthly model limits.',
        },
        {
          heading: 'Plans',
          body: 'The free plan is $0. Recurring Pro subscriptions are billed through Stripe. Eligible accounts can start a 7-day free trial by entering a payment method at Checkout. Stripe charges the saved payment method for the chosen plan after 7 days unless you cancel. One trial is available per account.',
        },
      ],
    },
    es: {
      title: 'Términos del servicio',
      updated: '27 de diciembre de 2026',
      sections: [
        {
          heading: 'El servicio',
          body: 'Lumen convierte los apuntes que tú aportas en un simulador de examen, una guía de estudio, repasos de preguntas falladas, tarjetas y una cola de repaso. Conservas los derechos de tus apuntes. Autorizas a Lumen a procesar ese texto para armar tus sets.',
        },
        {
          heading: 'Cuentas',
          body: 'Puedes estudiar como invitado en este dispositivo. Una cuenta guarda los mazos en el servidor ligados a tu correo. Tú respondes por la contraseña y por la actividad de tu cuenta.',
        },
        {
          heading: 'Uso aceptable',
          body: 'No subas material que no puedas usar, no intentes romper el servicio ni saturar la generación. Los planes Gratis y Pro tienen límites de mazos, longitud y uso mensual del modelo.',
        },
        {
          heading: 'Planes',
          body: 'El plan gratis cuesta $0. Las suscripciones Pro recurrentes se cobran con Stripe. Las cuentas elegibles pueden empezar una prueba gratis de 7 días ingresando un método de pago. Stripe cobra el plan elegido después de 7 días, salvo que canceles. Hay una sola prueba por cuenta.',
        },
      ],
    },
  },
  privacy: {
    en: {
      title: 'Privacy Policy',
      updated: 'December 18, 2026',
      sections: [
        {
          heading: 'What we store',
          body: 'Guest decks stay in this browser. Accounts store your email, a salted password hash, session ids, decks, cards, review progress, and billing status in Cloudflare D1 when that database is configured. Otherwise the preview keeps them in memory on the server process.',
        },
        {
          heading: 'Generation',
          body: 'If a model key is configured, the source text you submit is sent to that model provider to draft cards. If the model is unavailable, cards are built on the device or worker without that call.',
        },
        {
          heading: 'Payments',
          body: 'Stripe processes card payments when billing is enabled. Lumen stores the Stripe customer and subscription ids, not your full card number.',
        },
        {
          heading: 'Sharing',
          body: 'We do not sell personal information. Data is shared only with the infrastructure and model or email providers needed to run the feature you turned on.',
        },
        {
          heading: 'Export and deletion',
          body: 'Signed-in users can export their account data as JSON and can delete the account. Deletion removes that user’s rows (profile, sessions, decks, cards, and study progress) and does not delete anyone else’s data.',
        },
      ],
    },
    es: {
      title: 'Política de privacidad',
      updated: '18 de diciembre de 2026',
      sections: [
        {
          heading: 'Qué guardamos',
          body: 'Los mazos de invitado se quedan en este navegador. Las cuentas guardan tu correo, un hash de contraseña con sal, ids de sesión, mazos, tarjetas, progreso y estado de facturación en Cloudflare D1 cuando esa base está configurada. Si no, la vista previa los mantiene en memoria del proceso.',
        },
        {
          heading: 'Generación',
          body: 'Si hay una clave de modelo, el texto que envías se manda a ese proveedor para redactar tarjetas. Si el modelo no está disponible, las tarjetas se arman en el dispositivo o en el worker sin esa llamada.',
        },
        {
          heading: 'Pagos',
          body: 'Stripe procesa los pagos cuando la facturación está activa. Lumen guarda los ids de cliente y suscripción de Stripe, no el número completo de tu tarjeta.',
        },
        {
          heading: 'Cesión',
          body: 'No vendemos información personal. Los datos se comparten solo con la infraestructura y los proveedores de modelo o correo necesarios para la función que activaste.',
        },
        {
          heading: 'Exportación y eliminación',
          body: 'Quien tiene cuenta puede exportar sus datos en JSON y eliminar la cuenta. La eliminación borra solo las filas de ese usuario (perfil, sesiones, mazos, tarjetas y progreso) y no borra los datos de nadie más.',
        },
      ],
    },
  },
  refunds: {
    en: {
      title: 'Refunds and billing',
      updated: 'December 27, 2026',
      sections: [
        {
          heading: 'When billing is off',
          body: 'If Stripe keys and price ids are not configured, Lumen cannot create a Checkout session or charge a card.',
        },
        {
          heading: 'Subscriptions',
          body: 'Pro renews monthly or yearly through Stripe, or as a semester pass when that price is configured. Eligible recurring plans start with a 7-day free trial. A payment method is required, and billing starts after 7 days unless you cancel. You can cancel in the billing portal. During a trial, access continues until the trial ends. After a paid period starts, access continues until the end of the period already paid.',
        },
        {
          heading: 'Refunds',
          body: 'Request a refund within 14 days of a first charge if you have not used Pro generation heavily. Email the address on your receipt. Statutory withdrawal rights still apply where the law requires them. Test-mode payments are not real charges.',
        },
      ],
    },
    es: {
      title: 'Reembolsos y facturación',
      updated: '27 de diciembre de 2026',
      sections: [
        {
          heading: 'Cuando la facturación está apagada',
          body: 'Si no hay claves ni precios de Stripe, Lumen no puede crear una sesión de pago ni cobrar una tarjeta.',
        },
        {
          heading: 'Suscripciones',
          body: 'Pro se renueva cada mes o cada año con Stripe, o como pase de semestre cuando ese precio está configurado. Los planes recurrentes elegibles empiezan con una prueba gratis de 7 días. Hace falta un método de pago, y la facturación comienza después de 7 días, salvo que canceles. Puedes cancelar en el portal de facturación. Durante la prueba, el acceso sigue hasta que termina. Después de un periodo pagado, el acceso sigue hasta el fin del periodo ya pagado.',
        },
        {
          heading: 'Reembolsos',
          body: 'Pide un reembolso dentro de los 14 días del primer cargo si no usaste de forma intensa la generación Pro. Escribe al correo del recibo. Los derechos de desistimiento legales siguen vigentes donde correspondan. Los pagos en modo de prueba no son cargos reales.',
        },
      ],
    },
  },
}

export function legalDoc(kind: 'terms' | 'privacy' | 'refunds', locale: Locale): LegalDoc {
  return docs[kind][locale]
}
