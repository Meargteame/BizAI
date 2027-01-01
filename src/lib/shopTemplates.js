/**
 * The looks a seller can choose for the shop window. The server checks a choice against this list.
 * Each one is a layout in src/app/shop/[slug]/looks.jsx and a part of src/styles/shop-looks.css.
 */
export const SHOP_TEMPLATES = [
  { id: 'pop', name: 'Pop', about: 'Floating pictures and a dark shelf of bright cards', colours: ['#f2f2f3', '#0b0b0d', '#ff5436'] },
  { id: 'catalogue', name: 'Catalogue', about: 'Categories at the side and sorting, for many products', colours: ['#ffffff', '#e6e1fb', '#2a00d8'] },
  { id: 'gallery', name: 'Gallery', about: 'A fan of pictures under a big name, for art and fashion', colours: ['#f3f3f3', '#1b1b1b', '#2563eb'] },
  { id: 'soft', name: 'Soft', about: 'Calm rounded cards on pale blue', colours: ['#f4f9fe', '#ffffff', '#0b78bd'] },
  { id: 'story', name: 'Story', about: 'One product at a time, for a shop with only a few', colours: ['#ffffff', '#111114', '#c93d0c'] },
  { id: 'studio', name: 'Studio', about: 'Bold capitals, blue and lime, outlined cards', colours: ['#edeae7', '#3d38e6', '#cdf253'] },
  { id: 'class', name: 'Classroom', about: 'Friendly purple and orange, for courses and services', colours: ['#ffffff', '#7a6196', '#ffb55e'] },
  { id: 'pulse', name: 'Pulse', about: 'Quiet grey with soft colour cards and large tiles', colours: ['#eeeeee', '#ffffff', '#ec4fa5'] },
  { id: 'clip', name: 'Clipboard', about: 'Bright blue, categories as pinned notes', colours: ['#3893ff', '#ffffff', '#c8f52f'] },
  { id: 'loud', name: 'Loud', about: 'A giant name on cobalt with drawn arrows', colours: ['#0038c8', '#ffffff', '#aaff00'] },
  { id: 'night', name: 'Night', about: 'Black, with tabs and a list or grid to choose', colours: ['#000000', '#17171a', '#7a2bff'] },
  { id: 'menu', name: 'Menu', about: 'One neat card with a list, for cafés and restaurants', colours: ['#fafafa', '#b3e5fc', '#1f1f22'] },
  { id: 'burst', name: 'Starburst', about: 'Lime, blue and charcoal with playful tags, for children and courses', colours: ['#c9f04f', '#2e3029', '#4038e8'] },
  { id: 'bakery', name: 'Bakery', about: 'Cream and blue with scalloped edges, and your FAQs', colours: ['#0b43bd', '#fff9ea', '#d9f24f'] },
  { id: 'lookbook', name: 'Lookbook', about: 'A wall of pictures in a yellow frame, for clothes and beauty', colours: ['#ffcc00', '#ffffff', '#111111'] },
];

export const DEFAULT_TEMPLATE = 'pop';
export const isShopTemplate = (id) => SHOP_TEMPLATES.some((t) => t.id === id);

/** What a seller can leave out of the shop window. */
export const SHOP_DETAILS = [
  { id: 'phone', name: 'Phone number' },
  { id: 'location', name: 'Location' },
  { id: 'hours', name: 'Open or closed now', about: 'Some designs never show it' },
  { id: 'sold_out', name: 'Products with every size sold out', about: 'Products you hide are never shown' },
];
export const MAX_NOTICE = 160;
