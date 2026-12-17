export interface JobItem {
  id: string;
  slug?: string;
  title: string;
  company: string;
  meta: string;
  salary: string;
  logo: string;
  logoBg: string;
  logoColor: string;
  mode: string;
  exp: string;
  location: string;
  type: string;
  description: string;
  applyUrl?: string;
  skills?: string[];
  department?: string;
}

export const DEFAULT_JOBS: JobItem[] = [
  {
    id: 'm0',
    title: 'Content & E-commerce Manager',
    company: 'Himmaleh Sports',
    meta: 'Himmaleh Sports · Onsite · 2+ yrs · 25d ago',
    salary: '₹6–10L',
    logo: 'H',
    logoBg: '#FFF7ED',
    logoColor: '#C2410C',
    mode: 'Onsite',
    exp: '2+ yrs',
    location: 'Dehradun / Onsite',
    type: 'Full-time',
    description: 'Manage Shopify e-commerce operations, digital marketing campaigns, catalog management, customer retention, and brand story for an outdoor Himalayan brand.',
    skills: ['Shopify', 'E-commerce', 'Digital Marketing', 'Catalog Management']
  },
  {
    id: 'm1',
    title: 'Senior Product Designer',
    company: 'Google',
    meta: 'Google · Hybrid · Bengaluru · 2d ago',
    salary: '₹18–32L',
    logo: 'G',
    logoBg: '#EFF6FF',
    logoColor: '#1A73E8',
    mode: 'Hybrid',
    exp: '5+ yrs',
    location: 'Bengaluru',
    type: 'Full-time',
    description: 'Design intuitive interfaces, create multi-modal design systems, and lead design thinking across Google Cloud and developer ecosystem products in India.',
    skills: ['Figma', 'Design Systems', 'UI/UX', 'Interaction Design']
  },
  {
    id: 'm2',
    title: 'UX Researcher',
    company: 'Microsoft',
    meta: 'Microsoft · Remote · 5d ago',
    salary: '₹16–30L',
    logo: 'M',
    logoBg: '#EFF6FF',
    logoColor: '#0067B8',
    mode: 'Remote',
    exp: '2+ yrs',
    location: 'Remote',
    type: 'Full-time',
    description: 'Conduct qualitative user studies, usability testing, and persona research to influence next-generation productivity and AI tools.',
    skills: ['User Research', 'Usability Testing', 'Qualitative Analysis', 'Figma']
  },
  {
    id: 'm3',
    title: 'Product Designer',
    company: 'Amazon',
    meta: 'Amazon · Onsite · Bengaluru · 1d ago',
    salary: '₹12–20L',
    logo: 'A',
    logoBg: '#FFFBEB',
    logoColor: '#B45309',
    mode: 'Onsite',
    exp: '2+ yrs',
    location: 'Bengaluru',
    type: 'Full-time',
    description: 'Craft delightful shopping, fulfillment, and seller experiences for Amazon India marketplace millions of daily users.',
    skills: ['Figma', 'Wireframing', 'Prototyping', 'E-commerce UI']
  },
  {
    id: 'm4',
    title: 'Full Stack React Engineer',
    company: 'Meta',
    meta: 'Meta · Remote · 3+ yrs · 3d ago',
    salary: '₹22–38L',
    logo: 'M',
    logoBg: '#EFF6FF',
    logoColor: '#1877F2',
    mode: 'Remote',
    exp: '2+ yrs',
    location: 'Remote, India',
    type: 'Full-time',
    description: 'Build high-performance web interfaces and distributed frontend architectures serving billions of real-time interactions globally.',
    skills: ['React', 'Node.js', 'TypeScript', 'GraphQL', 'REST APIs']
  },
  {
    id: 'm5',
    title: 'Senior Frontend Architect',
    company: 'Swiggy',
    meta: 'Swiggy · Hybrid · Bengaluru · 4d ago',
    salary: '₹18–28L',
    logo: 'S',
    logoBg: '#FFF7ED',
    logoColor: '#EA580C',
    mode: 'Hybrid',
    exp: '5+ yrs',
    location: 'Bengaluru',
    type: 'Full-time',
    description: 'Architect low-latency consumer ordering surfaces, design micro-frontends, and lead performance engineering for high-traffic food and Instamart checkouts.',
    skills: ['React', 'Performance Optimization', 'Architecture', 'TypeScript']
  },
  {
    id: 'm6',
    title: 'Lead UI/UX Designer',
    company: 'CRED',
    meta: 'CRED · Onsite · Bengaluru · 1d ago',
    salary: '₹24–40L',
    logo: 'C',
    logoBg: '#F3F4F6',
    logoColor: '#111827',
    mode: 'Onsite',
    exp: '5+ yrs',
    location: 'Bengaluru',
    type: 'Full-time',
    description: 'Pioneer high-craft micro-interactions, neo-brutalist financial user interfaces, and engaging rewards mechanics for creditworthy members.',
    skills: ['Figma', 'Micro-interactions', 'Design Systems', 'Fintech UI']
  },
  {
    id: 'm7',
    title: 'Growth Product Manager',
    company: 'Razorpay',
    meta: 'Razorpay · Hybrid · Bengaluru · 6d ago',
    salary: '₹20–34L',
    logo: 'R',
    logoBg: '#EFF6FF',
    logoColor: '#2563EB',
    mode: 'Hybrid',
    exp: '2+ yrs',
    location: 'Bengaluru',
    type: 'Full-time',
    description: 'Lead checkout conversion rate optimization, merchant onboardings, and developer API experience for India leading payment gateway.',
    skills: ['A/B Testing', 'Conversion Optimization', 'Product Analytics', 'SQL']
  },
  {
    id: 'm8',
    title: 'Visual & Brand Designer',
    company: 'Zomato',
    meta: 'Zomato · Onsite · Gurugram · 5d ago',
    salary: '₹14–22L',
    logo: 'Z',
    logoBg: '#FEF2F2',
    logoColor: '#DC2626',
    mode: 'Onsite',
    exp: '2+ yrs',
    location: 'Gurugram',
    type: 'Full-time',
    description: 'Create memorable visual campaigns, quirky typography illustrations, and social brand collateral for millions of hungry foodies.',
    skills: ['Illustration', 'Typography', 'Branding', 'Adobe Creative Suite']
  },
  {
    id: 'm9',
    title: 'Backend Node.js Developer',
    company: 'Zepto',
    meta: 'Zepto · Onsite · Mumbai · 2d ago',
    salary: '₹16–28L',
    logo: 'Z',
    logoBg: '#FAF5FF',
    logoColor: '#7C3AED',
    mode: 'Onsite',
    exp: '2+ yrs',
    location: 'Mumbai',
    type: 'Full-time',
    description: 'Power real-time dispatch algorithms, microsecond dark store inventory routing, and 10-minute delivery backend logistics.',
    skills: ['Node.js', 'PostgreSQL', 'Redis', 'Microservices', 'Kafka']
  }
];
