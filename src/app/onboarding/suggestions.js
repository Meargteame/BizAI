/** What the dropdowns of the first product offer. Owners can always type something else. */
const BY_TYPE = {
  'Café / Coffee Shop': [['Macchiato', 'Coffee', 'Latte', 'Tea', 'Coffee beans, 1 kg', 'Cake'], ['Hot drinks', 'Cold drinks', 'Coffee beans', 'Food', 'Pastries']],
  Restaurant: [['Doro wat', 'Tibs', 'Shiro', 'Beyaynetu', 'Kitfo', 'Pizza', 'Burger'], ['Main dishes', 'Fasting food', 'Breakfast', 'Drinks', 'Desserts']],
  'Retail Shop': [['Gift box', 'Handbag', 'Water bottle', 'Perfume', 'Watch'], ['Household', 'Gifts', 'Accessories', 'Cosmetics', 'Food']],
  'Beauty Salon / Spa': [['Haircut', 'Braids', 'Manicure', 'Pedicure', 'Facial', 'Massage', 'Bridal make-up'], ['Hair', 'Nails', 'Skin care', 'Massage', 'Make-up']],
  'Healthcare / Clinic': [['Consultation', 'Dental check-up', 'Teeth cleaning', 'Eye test', 'Laboratory test'], ['Consultations', 'Dental', 'Laboratory', 'Eye care', 'Pharmacy']],
  'Education / Tutoring': [['Math tutoring', 'English course', 'Computer course', 'Exam preparation', 'Online course'], ['Courses', 'Tutoring', 'Languages', 'Computer skills', 'Books']],
  'Fashion / Clothing': [['Dress', 'Habesha kemis', 'Shoes', 'Jacket', 'T-shirt', 'Handbag'], ['Women', 'Men', 'Children', 'Shoes', 'Traditional', 'Accessories']],
  Electronics: [['Smartphone', 'Laptop', 'Headphones', 'Phone charger', 'Television', 'Phone repair'], ['Phones', 'Computers', 'Accessories', 'TV and audio', 'Repairs']],
  'Real Estate': [['Apartment for sale', 'Apartment for rent', 'House for sale', 'Office for rent', 'Land'], ['For sale', 'For rent', 'Commercial', 'Land']],
  Photography: [['Wedding package', 'Portrait session', 'Event photography', 'Video production', 'Photo printing'], ['Weddings', 'Portraits', 'Events', 'Video', 'Printing']],
  'Bakery / Pastry': [['Birthday cake', 'Wedding cake', 'Bread', 'Croissant', 'Cookies'], ['Cakes', 'Bread', 'Pastries', 'Cookies']],
};
const OTHER = [['Consultation', 'Delivery', 'Repair', 'Rental', 'Gift box'], ['Products', 'Services', 'Accessories', 'Rentals']];

export const suggestionsFor = (businessType) => {
  const [names, categories] = BY_TYPE[businessType] || OTHER;
  return { names, categories };
};

export const PRICES = [
  { value: '', label: 'It varies' },
  ...[100, 250, 500, 1000, 2500, 5000, 10000].map((n) => ({ value: String(n), label: `${n.toLocaleString('en-US')} Birr` })),
];
