export interface FreelancerItem {
  id: number;
  name: string;
  role: string;
  cat: 'content' | 'video' | 'design' | 'dev' | 'marketing';
  city: string;
  rating: number;
  jobs: number;
  exp: number;
  resp: number;
  start: number; // 0: Today, 1: Tomorrow, 2: This week
  skills: string[];
  rate: string;
  unit: string;
  proj: number;
  slots: number;
  ver: [number, number, number]; // [id, portfolio, payment]
  boost: boolean;
  img: string;
  isRealCandidate?: boolean;
  whatsapp?: string;
  waOn?: boolean;
  about?: string;
  plan?: string | null;
  apply_url?: string;
  company_website?: string;
  fullLocation?: string;
  fullDescription?: string;
}

export const FREELANCERS_DATA: FreelancerItem[] = [
  { id: 0, name: "Ananya Verma", role: "SaaS Content Writer", cat: "content", city: "Pune", rating: 4.9, jobs: 120, exp: 3, resp: 100, start: 0, skills: ["SaaS Copy", "SEO Writing", "Notion"], rate: "₹4", unit: "/word", proj: 2000, slots: 3, ver: [1, 1, 1], boost: true, img: "women/68" },
  { id: 1, name: "Rohit Malhotra", role: "Voice-over & Audio Editor", cat: "video", city: "Lucknow", rating: 4.8, jobs: 80, exp: 5, resp: 95, start: 1, skills: ["Voice-over", "Audio Editing", "Hindi + English"], rate: "₹2,500", unit: "/project", proj: 2500, slots: 5, ver: [1, 1, 0], boost: false, img: "men/52" },
  { id: 2, name: "Meher Kaur", role: "Logo & Brand Designer", cat: "design", city: "Delhi", rating: 5.0, jobs: 150, exp: 4, resp: 98, start: 0, skills: ["Figma", "Branding", "Illustration"], rate: "₹3,000", unit: "/logo", proj: 3000, slots: 2, ver: [1, 1, 1], boost: false, img: "women/54" },
  { id: 3, name: "Arjun Nair", role: "React Developer", cat: "dev", city: "Bengaluru", rating: 4.9, jobs: 96, exp: 6, resp: 99, start: 0, skills: ["React", "Next.js", "TypeScript"], rate: "₹15,000", unit: "/project", proj: 15000, slots: 2, ver: [1, 1, 1], boost: true, img: "men/32" },
  { id: 4, name: "Sneha Iyer", role: "Social Media Marketer", cat: "marketing", city: "Chennai", rating: 4.7, jobs: 64, exp: 3, resp: 92, start: 2, skills: ["Instagram", "Reels Strategy", "Ads"], rate: "₹8,000", unit: "/month", proj: 8000, slots: 4, ver: [1, 1, 0], boost: false, img: "women/44" },
  { id: 5, name: "Karan Mehta", role: "Video Editor — Reels & YouTube", cat: "video", city: "Mumbai", rating: 4.8, jobs: 110, exp: 4, resp: 97, start: 0, skills: ["Premiere Pro", "Reels", "Motion Text"], rate: "₹1,500", unit: "/video", proj: 1500, slots: 6, ver: [1, 1, 1], boost: false, img: "men/75" },
  { id: 6, name: "Pooja Sharma", role: "UI/UX Designer", cat: "design", city: "Jaipur", rating: 4.9, jobs: 72, exp: 5, resp: 96, start: 1, skills: ["Figma", "Design Systems", "Prototyping"], rate: "₹12,000", unit: "/project", proj: 12000, slots: 2, ver: [1, 1, 1], boost: true, img: "women/12" },
  { id: 7, name: "Imran Qureshi", role: "WordPress Developer", cat: "dev", city: "Hyderabad", rating: 4.6, jobs: 58, exp: 4, resp: 90, start: 2, skills: ["WordPress", "Elementor", "WooCommerce"], rate: "₹6,000", unit: "/site", proj: 6000, slots: 3, ver: [1, 0, 0], boost: false, img: "men/22" },
  { id: 8, name: "Riya Das", role: "Copywriter", cat: "content", city: "Kolkata", rating: 4.7, jobs: 88, exp: 2, resp: 94, start: 0, skills: ["Ad Copy", "Blog Writing", "Hindi + English"], rate: "₹2", unit: "/word", proj: 1500, slots: 5, ver: [1, 1, 0], boost: false, img: "women/33" },
  { id: 9, name: "Vikram Singh", role: "Performance Marketer", cat: "marketing", city: "Gurugram", rating: 4.8, jobs: 49, exp: 7, resp: 98, start: 1, skills: ["Meta Ads", "Google Ads", "Analytics"], rate: "₹20,000", unit: "/month", proj: 20000, slots: 1, ver: [1, 1, 1], boost: false, img: "men/41" },
  { id: 10, name: "Neha Joshi", role: "Illustrator", cat: "design", city: "Indore", rating: 4.9, jobs: 134, exp: 6, resp: 99, start: 0, skills: ["Procreate", "Character Art", "Book Covers"], rate: "₹2,000", unit: "/illustration", proj: 2000, slots: 3, ver: [1, 1, 1], boost: true, img: "women/26" },
  { id: 11, name: "Aditya Rao", role: "Python Developer", cat: "dev", city: "Bengaluru", rating: 4.7, jobs: 61, exp: 5, resp: 93, start: 2, skills: ["Python", "Django", "APIs"], rate: "₹10,000", unit: "/project", proj: 10000, slots: 2, ver: [1, 0, 1], boost: false, img: "men/64" }
];
