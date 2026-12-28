import type { Product, ProductCategory } from '../types/store';

export const VANFIREZ_GROUP_URL = 'https://vanfirez-group.netlify.app';
export const BUSINESS_OWNER_NAME = 'NWANKWO AKACHUKWU VICTORY';
export const BUSINESS_EMAIL = 'vanfirez091@gmail.com';
export const BUSINESS_PHONE_RAW = '+2349161585677';
export const BUSINESS_PHONE_DISPLAY = '+234 916 158 5677';
export const BUSINESS_TELEGRAM_URL = 'https://t.me/+2349161585677';
export const HERO_IMAGE = '/src/assets/images/hero_museum_gallery_1796915278372.jpg';

export const CATEGORIES: ('All' | ProductCategory)[] = [
  'All',
  'Digital Products',
  'Education',
  'Technology',
  'Physical Products',
];

export const CURATED_IMAGE_PRESETS = [
  {
    label: 'Specimen Plate (No photo)',
    url: '',
  },
  {
    label: 'Digital Tablet & Brass Stylus',
    url: '/src/assets/images/product_digital_guide_1796915278259.jpg',
  },
  {
    label: 'Engineering Manual & Gear',
    url: '/src/assets/images/product_auto_fundamentals_1796915279735.jpg',
  },
  {
    label: 'Modular Hardware Dock & Prism',
    url: '/src/assets/images/product_ai_toolkit_1796915279690.jpg',
  },
  {
    label: 'Study Workbook & Walnut Ruler',
    url: '/src/assets/images/product_study_course_1796915281022.jpg',
  },
  {
    label: 'Everyday Carry Utility Kit',
    url: '/src/assets/images/product_everyday_essentials_1796915281723.jpg',
  },
  {
    label: 'Museum Gallery Display',
    url: HERO_IMAGE,
  },
];

export const PRODUCTS: Product[] = [
  {
    id: 'vfz-dig-01',
    accessionCode: 'VFZ-DIG-01',
    name: 'Digital Learning Guide',
    category: 'Digital Products',
    fulfillment: 'digital',
    price: 2500,
    image: '/src/assets/images/product_digital_guide_1796915278259.jpg',
    imageAlt: 'Matte black tablet displaying structured geometric reference grids beside a brushed brass stylus on travertine stone',
    shortDescription:
      'Structured digital field manual covering self-paced study systems, note architecture, and practical workflows.',
    curatorialNote:
      'Compiled by the VANFIREZ MUSEUM editorial desk as a foundational reference edition. Delivered as an indexed, print-ready digital monograph designed for tablets, e-readers, and desktop study.',
    specs: {
      format: 'Indexed PDF & EPUB Monograph (148 pages)',
      delivery: 'Instant digital dispatch after confirmation',
      scope: 'Personal & multi-device reference license',
      availability: 'In archive · Immediate release',
    },
    variants: [
      {
        id: 'single',
        label: 'Standard Edition',
        priceDelta: 0,
        note: 'Full PDF + EPUB monograph for personal study',
      },
      {
        id: 'annotated',
        label: 'Annotated + Templates',
        priceDelta: 1500,
        note: 'Includes editable study sheets and chapter checklists',
      },
    ],
    published: true,
    sortOrder: 10,
    source: 'starter',
  },
  {
    id: 'vfz-edu-02',
    accessionCode: 'VFZ-EDU-02',
    name: 'Automobile Fundamentals',
    category: 'Education',
    fulfillment: 'digital',
    price: 4000,
    image: '/src/assets/images/product_auto_fundamentals_1796915279735.jpg',
    imageAlt: 'Clothbound mechanical engineering manual beside a precision steel gear and brass caliper on limestone',
    shortDescription:
      'Comprehensive mechanical systems and fault-diagnosis handbook tailored for aspiring automotive technicians.',
    curatorialNote:
      'Bridges workshop practice with clear mechanical theory—covering powertrain geometry, braking hydraulics, electrical diagnostics, and preventive maintenance schedules.',
    specs: {
      format: 'Illustrated Digital Manual + Workshop Diagrams',
      delivery: 'Instant digital dispatch after confirmation',
      scope: '8 core technical modules with schematics',
      availability: 'In archive · Immediate release',
    },
    variants: [
      {
        id: 'handbook',
        label: 'Digital Handbook',
        priceDelta: 0,
        note: 'Complete 8-module mechanical systems manual',
      },
      {
        id: 'workshop-pack',
        label: 'Workshop Diagnostic Pack',
        priceDelta: 2500,
        note: 'Adds printable inspection sheets and wiring reference charts',
      },
    ],
    published: true,
    sortOrder: 20,
    source: 'starter',
  },
  {
    id: 'vfz-tec-03',
    accessionCode: 'VFZ-TEC-03',
    name: 'AI Productivity Toolkit',
    category: 'Technology',
    fulfillment: 'digital',
    price: 6500,
    image: '/src/assets/images/product_ai_toolkit_1796915279690.jpg',
    imageAlt: 'Anodized dark slate modular hardware dock and optical glass prism resting on warm stone plinth',
    shortDescription:
      'Curated workflow templates, structured prompt architectures, and operational checklists for modern digital teams.',
    curatorialNote:
      'Built for operators, researchers, and builders under the VANFIREZ GROUP technology track. Eliminates trial-and-error with repeatable documentation, synthesis, and automation blueprints.',
    specs: {
      format: 'Digital Workspace Bundle (Markdown, Notion & CSV)',
      delivery: 'Instant digital dispatch after confirmation',
      scope: '45+ tested workflow blueprints & guides',
      availability: 'In archive · Updated quarterly',
    },
    variants: [
      {
        id: 'solo',
        label: 'Individual License',
        priceDelta: 0,
        note: 'Single-operator toolkit & quarterly updates',
      },
      {
        id: 'studio',
        label: 'Studio Team Pack',
        priceDelta: 5500,
        note: 'Multi-seat operational license for small teams',
      },
    ],
    published: true,
    sortOrder: 30,
    source: 'starter',
  },
  {
    id: 'vfz-edu-04',
    accessionCode: 'VFZ-EDU-04',
    name: 'Applied Study Course',
    category: 'Education',
    fulfillment: 'digital',
    price: 8000,
    image: '/src/assets/images/product_study_course_1796915281022.jpg',
    imageAlt: 'Open lay-flat study workbook showing geometric symmetry diagrams with a charcoal fountain pen and walnut ruler',
    shortDescription:
      'Self-paced structured curriculum with guided exercises, worked problem sets, and mastery benchmarks.',
    curatorialNote:
      'Designed around deliberate practice rather than passive reading. Each unit pairs concise visual theory with hands-on drills and self-grading rubrics.',
    specs: {
      format: '6-Week Self-Paced Digital Curriculum',
      delivery: 'Instant digital dispatch after confirmation',
      scope: 'Video briefs, workbooks & assessment keys',
      availability: 'In archive · Open enrollment',
    },
    variants: [
      {
        id: 'self-paced',
        label: 'Self-Paced Track',
        priceDelta: 0,
        note: 'Full curriculum materials and exercise keys',
      },
      {
        id: 'reviewed',
        label: 'Reviewed Track',
        priceDelta: 4000,
        note: 'Includes written feedback on final capstone exercise',
      },
    ],
    published: true,
    sortOrder: 40,
    source: 'starter',
  },
  {
    id: 'vfz-phy-05',
    accessionCode: 'VFZ-PHY-05',
    name: 'Everyday Essentials Kit',
    category: 'Physical Products',
    fulfillment: 'physical',
    price: 12000,
    image: '/src/assets/images/product_everyday_essentials_1796915281723.jpg',
    imageAlt: 'Everyday carry kit on limestone featuring a matte black insulated flask, leather notebook cover, brass pen, and woven pouch',
    shortDescription:
      'Curated physical utility set combining a matte insulated flask, stitched notebook sleeve, brass pen, and organizer pouch.',
    curatorialNote:
      'Selected for durability and quiet utility in workshops, studios, and daily transit. Dispatched directly from our physical fulfillment desk; delivery fees are confirmed prior to final payment.',
    specs: {
      format: '4-Piece Physical Utility Kit',
      delivery: 'Tracked physical courier dispatch (3–5 business days)',
      scope: 'Matte steel flask, leather sleeve, brass pen, pouch',
      availability: 'In stock · Limited curated batch',
    },
    variants: [
      {
        id: 'obsidian-brass',
        label: 'Obsidian & Brass',
        priceDelta: 0,
        note: 'Matte black hardware with warm dark brown leather sleeve',
      },
      {
        id: 'gift-boxed',
        label: 'Archival Gift Box',
        priceDelta: 2000,
        note: 'Packaged in a numbered VANFIREZ MUSEUM presentation box',
      },
    ],
    published: true,
    sortOrder: 50,
    source: 'starter',
  },
  {
    id: 'vfz-tec-06',
    accessionCode: 'VFZ-TEC-06',
    name: 'Software Service',
    category: 'Technology',
    fulfillment: 'digital',
    price: 5000,
    imageAlt: 'Architectural technical specification plate for VANFIREZ MUSEUM Software Service consultation',
    shortDescription:
      'Focused technical consultation covering web deployment, digital storefront setup, or workflow architecture review.',
    curatorialNote:
      'A direct engineering touchpoint from VANFIREZ MUSEUM. Ideal for founders and teams seeking a crisp technical audit, domain & hosting configuration, or pragmatic software roadmap.',
    specs: {
      format: '45-Minute Live Technical Session + Written Brief',
      delivery: 'Scheduled digitally within 24–48 hours',
      scope: 'Architecture review, deployment audit & next-step roadmap',
      availability: 'Available · Weekly studio slots',
    },
    variants: [
      {
        id: 'audit',
        label: 'Architecture Audit',
        priceDelta: 0,
        note: '45-minute technical review + summary action brief',
      },
      {
        id: 'implementation',
        label: 'Setup & Launch Session',
        priceDelta: 7500,
        note: '90-minute hands-on configuration & deployment walkthrough',
      },
    ],
    published: true,
    sortOrder: 60,
    source: 'starter',
  },
];

export function formatNaira(amount: number): string {
  return '₦' + amount.toLocaleString('en-NG');
}
