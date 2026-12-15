/** Everything about the lineup lives here. IDs match the API catalog. */
export type FlavourId =
  | 'mojito-mood'
  | 'pine-express'
  | 'strawberry-rush'
  | 'passion-star'
  | 'long-nite'
  | 'strawberry-bliss';

export interface Flavour {
  id: FlavourId;
  name: string;
  kind: 'Cocktail' | 'Mocktail';
  /** square can shot */
  image: string;
  /** colour sampled from the can photography */
  tint: string;
  /** one-liner used on the home lineup */
  pitch: string;
  /** factual description used on flavours / events pages */
  description: string;
  /** big word on the intro loader (hero flavours only) */
  loaderWord?: string;
}

export const FLAVOURS: Flavour[] = [
  {
    id: 'mojito-mood', name: 'Mojito Mood', kind: 'Cocktail', image: '/cans/mojito-mood.jpg', tint: '#e4e9be', loaderWord: 'Mojito',
    pitch: 'Mint, lime, a cool finish. The one you start with when the night is still open.',
    description: 'A refreshing, minty mojito-inspired cocktail. Mint, lime, a cool finish.',
  },
  {
    id: 'pine-express', name: 'Pine Express', kind: 'Cocktail', image: '/cans/pineapple-express.jpg', tint: '#fbda68', loaderWord: 'Pine',
    pitch: 'Pineapple first. Smooth the rest of the way. Tropical without trying too hard.',
    description: 'A tropical pineapple-forward cocktail with a smooth, refreshing finish.',
  },
  {
    id: 'strawberry-rush', name: 'Strawberry Rush', kind: 'Cocktail', image: '/cans/strawberry-bliss.jpg', tint: '#d76a75', loaderWord: 'Rush',
    pitch: 'Bright strawberry, sweet without getting sticky. Built for the table and the after-party.',
    description: 'A fruity strawberry cocktail with a sweet, vibrant taste.',
  },
  {
    id: 'passion-star', name: 'Passion Star', kind: 'Cocktail', image: '/photos/passion-star-studio.jpg', tint: '#eec5a1', loaderWord: 'Passion',
    pitch: 'Passionfruit, bold and fruity — inspired by the classic Pornstar Martini, ready in a can.',
    description: 'A boldly fruity passionfruit cocktail inspired by the classic Pornstar Martini.',
  },
  {
    id: 'long-nite', name: 'Long Nite', kind: 'Cocktail', image: '/cans/long-island.jpg', tint: '#e8c799', loaderWord: 'Nite',
    pitch: 'Citrus-forward and unapologetic. Made for staying out past the sensible hour.',
    description: 'A bold, citrus-forward cocktail made for the long night.',
  },
  {
    id: 'strawberry-bliss', name: 'Strawberry Bliss', kind: 'Mocktail', image: '/cans/strawberry-bliss.jpg', tint: '#f4bfc8',
    pitch: 'The same fruit energy, none of the alcohol. For the designated driver and the long night.',
    description: 'A sweet, fruity strawberry mocktail with a refreshing finish. Zero alcohol.',
  },
];

/** Hero + loader use the can shots of the five cocktails, in this order. */
export const HERO_FLAVOURS = FLAVOURS.filter(f => f.loaderWord).map(f =>
  f.id === 'passion-star' ? { ...f, image: '/cans/pornstar-martini.jpg' } : f,
);

export const flavourById = (id: string) => FLAVOURS.find(f => f.id === id);

/** Cocktails are ₦6,000 a can; the mocktail (Strawberry Bliss) is ₦5,000. Must match the API's PRODUCTS. */
export const PRICE_NAIRA = 6000;
export const MOCKTAIL_PRICE_NAIRA = 5000;
export const priceNaira = (f: Pick<Flavour, 'kind'>) => (f.kind === 'Mocktail' ? MOCKTAIL_PRICE_NAIRA : PRICE_NAIRA);

export interface Bundle { id: string; name: string; cans: number; priceNaira: number; image: string; tagline: string }

/** Ready-made packs, mixed flavours. Prices must match the API's PRODUCTS list. */
export const BUNDLES: Bundle[] = [
  { id: 'solo-night', name: 'Solo Night', cans: 2, priceNaira: 10000, image: '/bundles/solo-night.jpg', tagline: 'Make staying in feel like a plan.' },
  { id: 'date-night', name: 'Date Night', cans: 4, priceNaira: 24000, image: '/bundles/date-night.jpg', tagline: 'Less stress. Better drinks. More time together.' },
  { id: 'gift-box', name: 'Gift Box', cans: 6, priceNaira: 30000, image: '/bundles/gift-box.jpg', tagline: 'A gift they can sip and savour.' },
  { id: 'house-party', name: 'House Party', cans: 8, priceNaira: 44000, image: '/bundles/house-party.jpg', tagline: 'Host better. Enjoy your own party.' },
  { id: 'girls-trip', name: "Girls' Trip", cans: 10, priceNaira: 55000, image: '/bundles/girls-trip.jpg', tagline: 'The trip needs a Nitecap.' },
];
export const BUNDLE_TINT = '#f6a21a';
export const bundleById = (id: string) => BUNDLES.find(b => b.id === id);

export const CONTACT = {
  email: 'hi@nitecapcocktail.com',
  phoneDisplay: '+234 906 855 5148',
  whatsapp: 'https://wa.me/2349068555148',
  instagram: 'https://instagram.com/nitecapcocktail',
  x: 'https://x.com/nitecapcocktail',
  chowdeck: 'https://chowdeck.com/store/fola-agoro/restaurants/nitecap-cocktailsfola-agoroaqpxg8',
};

export const whatsapp = (message = "Hi Nitecap! I'd like to place an order.") =>
  `${CONTACT.whatsapp}?text=${encodeURIComponent(message)}`;

export const NAV_LINKS = [
  { to: '/flavours', label: 'Flavours' },
  { to: '/events', label: 'Events' },
  { to: '/stores', label: 'Where to buy' },
] as const;
