// The products the shop starts with. After the first save in My Shop, the list comes from Firestore.
// price: a number in naira, or null to show "Ask for price".
// colors: leave [] and the customer types the colour they want. lengths is not used.
export const SHOP = {
  name: "Curlz et Extension",
  whatsapp: "2348168935245", // country code first, no + and no spaces
};

export const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "curls", label: "Curls" },
  { id: "straight", label: "Straight & wave" },
  { id: "twists", label: "Twists" },
  { id: "human", label: "Human hair" },
  { id: "wraps", label: "Fashion wraps" },
];

export const PRODUCTS = [
  { id: "french-curls", name: "French Curls", cat: "curls", note: "Smooth at the top, spiral ends", price: null, unit: "", colors: [], lengths: [], img: "/img/french.webp", inStock: true },
  { id: "marley-twist", name: "Marley Twist", cat: "twists", note: "Soft, kinky rope texture", price: 8000, unit: "per bundle", colors: [], lengths: [], img: "/img/marley.webp", inStock: true },
  { id: "bodywave", name: "Body Wave", cat: "straight", note: "Deep, glossy waves", price: null, unit: "", colors: ["Honey blonde", "Dark brown"], lengths: [], img: "/img/bodywave.webp", inStock: true },
  { id: "bonestraight", name: "Bone Straight", cat: "straight", note: "Sleek from root to tip", price: null, unit: "", colors: [], lengths: [], img: "/img/bonestraight.webp", inStock: true },
  { id: "italian-curls", name: "Italian Curls", cat: "curls", note: "Big, bouncy ringlets", price: null, unit: "", colors: [], lengths: [], img: "/img/italian.webp", inStock: true },
  { id: "boho-curls", name: "Boho Curls", cat: "curls", note: "Small, soft, undone curls", price: null, unit: "", colors: [], lengths: [], img: "/img/boho.webp", inStock: true },
  { id: "human-hair", name: "Human Hair Extensions", cat: "human", note: "Natural movement and shine", price: null, unit: "", colors: [], lengths: [], img: "/img/human.webp", inStock: true },
  { id: "fashion-wraps", name: "Vintage Fashion Wraps", cat: "wraps", note: "Printed wraps to tie your way", price: null, unit: "", colors: [], lengths: [], img: "/img/wraps.webp", inStock: true },
];
