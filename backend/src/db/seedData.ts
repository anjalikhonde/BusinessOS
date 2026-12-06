import type { BusinessType } from '../types/domain';

export function getBuiltinTemplatesForType(businessType: BusinessType): Array<{
  idSuffix: string;
  name: string;
  paperSize: '58mm' | '80mm' | 'A5' | 'A4';
  configJson: Record<string, unknown>;
}> {
  if (businessType === 'kirana') {
    return [
      {
        idSuffix: 'tpl-kirana-80',
        name: 'Classic Thermal 80mm',
        paperSize: '80mm',
        configJson: {
          header: {
            showLogo: true,
            logoPosition: 'center',
            shopNameAlign: 'center',
            showAddress: true,
            showPhone: true,
            showGstin: true,
            tagline: 'Fresh Groceries & Daily Essentials',
          },
          meta: { fields: ['billNo', 'date', 'time', 'customer', 'phone', 'cashier'], layout: 'row' },
          itemsTable: {
            columns: [
              { key: 'sno', label: '#', widthPercent: 10, align: 'left', visible: true },
              { key: 'name', label: 'Item', widthPercent: 44, align: 'left', visible: true },
              { key: 'qty', label: 'Qty', widthPercent: 12, align: 'right', visible: true },
              { key: 'rate', label: 'Rate', widthPercent: 16, align: 'right', visible: true },
              { key: 'amount', label: 'Amt', widthPercent: 18, align: 'right', visible: true },
            ],
            showBorders: false,
            headerStyle: 'underlined',
          },
          totals: { rows: ['subtotal', 'discount', 'gst', 'total', 'paid', 'balance'], align: 'right', boldTotal: true },
          footer: {
            thankYouText: 'Thank you for shopping with us! Visit again.',
            termsText: 'Goods once sold will be exchanged within 24 hrs with bill.',
            showUpiQr: true,
            qrPosition: 'center',
            showSignatureLine: false,
          },
          style: { fontFamily: 'mono', baseFontSize: 11, divider: 'dashed' },
        },
      },
      {
        idSuffix: 'tpl-kirana-58',
        name: 'Compact 58mm',
        paperSize: '58mm',
        configJson: {
          header: {
            showLogo: false,
            logoPosition: 'center',
            shopNameAlign: 'center',
            showAddress: true,
            showPhone: true,
            showGstin: false,
            tagline: 'Quick Counter Slip',
          },
          meta: { fields: ['billNo', 'date', 'customer'], layout: 'stacked' },
          itemsTable: {
            columns: [
              { key: 'name', label: 'Item', widthPercent: 52, align: 'left', visible: true },
              { key: 'qty', label: 'Qty', widthPercent: 18, align: 'center', visible: true },
              { key: 'amount', label: 'Amt', widthPercent: 30, align: 'right', visible: true },
            ],
            showBorders: false,
            headerStyle: 'bold',
          },
          totals: { rows: ['subtotal', 'discount', 'total'], align: 'right', boldTotal: true },
          footer: {
            thankYouText: 'Dhanyawad! Visit again.',
            termsText: 'Inclusive of all taxes.',
            showUpiQr: false,
            qrPosition: 'center',
            showSignatureLine: false,
          },
          style: { fontFamily: 'mono', baseFontSize: 10, divider: 'dashed' },
        },
      },
      {
        idSuffix: 'tpl-kirana-a4',
        name: 'GST Invoice A4',
        paperSize: 'A4',
        configJson: {
          header: {
            showLogo: true,
            logoPosition: 'left',
            shopNameAlign: 'left',
            showAddress: true,
            showPhone: true,
            showGstin: true,
            tagline: 'Tax Invoice · Wholesale & Retail Supply',
          },
          meta: { fields: ['billNo', 'date', 'time', 'customer', 'phone', 'cashier'], layout: 'row' },
          itemsTable: {
            columns: [
              { key: 'sno', label: 'Sr.', widthPercent: 8, align: 'center', visible: true },
              { key: 'name', label: 'Description of Goods', widthPercent: 38, align: 'left', visible: true },
              { key: 'qty', label: 'Qty', widthPercent: 10, align: 'right', visible: true },
              { key: 'unit', label: 'Unit', widthPercent: 12, align: 'center', visible: true },
              { key: 'rate', label: 'Rate (₹)', widthPercent: 15, align: 'right', visible: true },
              { key: 'amount', label: 'Amount (₹)', widthPercent: 17, align: 'right', visible: true },
            ],
            showBorders: true,
            headerStyle: 'filled',
          },
          totals: { rows: ['subtotal', 'discount', 'gst', 'total', 'paid', 'balance'], align: 'right', boldTotal: true },
          footer: {
            thankYouText: 'Thank you for your business.',
            termsText: 'Subject to Pune Jurisdiction. E.&O.E.',
            showUpiQr: true,
            qrPosition: 'left',
            showSignatureLine: true,
          },
          style: { fontFamily: 'sans', baseFontSize: 12, divider: 'solid' },
        },
      },
    ];
  }

  if (businessType === 'clothing') {
    return [
      {
        idSuffix: 'tpl-clothing-80',
        name: 'Boutique Thermal 80mm',
        paperSize: '80mm',
        configJson: {
          header: {
            showLogo: true,
            logoPosition: 'center',
            shopNameAlign: 'center',
            showAddress: true,
            showPhone: true,
            showGstin: true,
            tagline: 'Curated Ethnic & Contemporary Wear',
          },
          meta: { fields: ['billNo', 'date', 'customer', 'phone', 'cashier'], layout: 'row' },
          itemsTable: {
            columns: [
              { key: 'name', label: 'Garment', widthPercent: 38, align: 'left', visible: true },
              { key: 'size', label: 'Size', widthPercent: 12, align: 'center', visible: true },
              { key: 'colour', label: 'Colour', widthPercent: 18, align: 'center', visible: true },
              { key: 'qty', label: 'Qty', widthPercent: 10, align: 'right', visible: true },
              { key: 'amount', label: 'Amt', widthPercent: 22, align: 'right', visible: true },
            ],
            showBorders: false,
            headerStyle: 'underlined',
          },
          totals: { rows: ['subtotal', 'discount', 'gst', 'total', 'paid'], align: 'right', boldTotal: true },
          footer: {
            thankYouText: 'Wear it with pride! Follow @vastraboutique.pune',
            termsText: 'Exchange within 7 days with intact price tag & bill.',
            showUpiQr: true,
            qrPosition: 'center',
            showSignatureLine: false,
          },
          style: { fontFamily: 'sans', baseFontSize: 11, divider: 'dashed' },
        },
      },
      {
        idSuffix: 'tpl-clothing-58',
        name: 'Compact Tag 58mm',
        paperSize: '58mm',
        configJson: {
          header: {
            showLogo: false,
            logoPosition: 'center',
            shopNameAlign: 'center',
            showAddress: true,
            showPhone: true,
            showGstin: false,
            tagline: 'Apparel Receipt',
          },
          meta: { fields: ['billNo', 'date', 'customer'], layout: 'stacked' },
          itemsTable: {
            columns: [
              { key: 'name', label: 'Item', widthPercent: 44, align: 'left', visible: true },
              { key: 'size', label: 'Sz', widthPercent: 16, align: 'center', visible: true },
              { key: 'colour', label: 'Clr', widthPercent: 18, align: 'center', visible: true },
              { key: 'amount', label: 'Amt', widthPercent: 22, align: 'right', visible: true },
            ],
            showBorders: false,
            headerStyle: 'bold',
          },
          totals: { rows: ['subtotal', 'discount', 'total'], align: 'right', boldTotal: true },
          footer: {
            thankYouText: 'Thank you for visiting Vastra!',
            termsText: 'No cash refund. Exchange only.',
            showUpiQr: false,
            qrPosition: 'center',
            showSignatureLine: false,
          },
          style: { fontFamily: 'mono', baseFontSize: 10, divider: 'dashed' },
        },
      },
      {
        idSuffix: 'tpl-clothing-a4',
        name: 'GST Retail Invoice A4',
        paperSize: 'A4',
        configJson: {
          header: {
            showLogo: true,
            logoPosition: 'left',
            shopNameAlign: 'left',
            showAddress: true,
            showPhone: true,
            showGstin: true,
            tagline: 'Apparel Tax Invoice',
          },
          meta: { fields: ['billNo', 'date', 'time', 'customer', 'phone', 'cashier'], layout: 'row' },
          itemsTable: {
            columns: [
              { key: 'sno', label: '#', widthPercent: 7, align: 'center', visible: true },
              { key: 'name', label: 'Style / Garment', widthPercent: 31, align: 'left', visible: true },
              { key: 'size', label: 'Size', widthPercent: 10, align: 'center', visible: true },
              { key: 'colour', label: 'Colour', widthPercent: 15, align: 'center', visible: true },
              { key: 'qty', label: 'Qty', widthPercent: 8, align: 'right', visible: true },
              { key: 'rate', label: 'MRP', widthPercent: 14, align: 'right', visible: true },
              { key: 'amount', label: 'Amount', widthPercent: 15, align: 'right', visible: true },
            ],
            showBorders: true,
            headerStyle: 'filled',
          },
          totals: { rows: ['subtotal', 'discount', 'gst', 'total', 'paid', 'balance'], align: 'right', boldTotal: true },
          footer: {
            thankYouText: 'Thank you for shopping at Vastra Boutique.',
            termsText: 'Dry clean recommended for silk & embroidered garments.',
            showUpiQr: true,
            qrPosition: 'left',
            showSignatureLine: true,
          },
          style: { fontFamily: 'serif', baseFontSize: 12, divider: 'solid' },
        },
      },
    ];
  }

  if (businessType === 'stationery') {
    return [
      {
        idSuffix: 'tpl-stationery-80',
        name: 'Standard Counter 80mm',
        paperSize: '80mm',
        configJson: {
          header: {
            showLogo: true,
            logoPosition: 'center',
            shopNameAlign: 'center',
            showAddress: true,
            showPhone: true,
            showGstin: true,
            tagline: 'Books · School Kits · Office Supplies',
          },
          meta: { fields: ['billNo', 'date', 'time', 'customer', 'cashier'], layout: 'row' },
          itemsTable: {
            columns: [
              { key: 'sno', label: '#', widthPercent: 10, align: 'left', visible: true },
              { key: 'name', label: 'Particulars', widthPercent: 45, align: 'left', visible: true },
              { key: 'qty', label: 'Qty', widthPercent: 12, align: 'right', visible: true },
              { key: 'rate', label: 'Rate', widthPercent: 15, align: 'right', visible: true },
              { key: 'amount', label: 'Amt', widthPercent: 18, align: 'right', visible: true },
            ],
            showBorders: false,
            headerStyle: 'underlined',
          },
          totals: { rows: ['subtotal', 'discount', 'gst', 'total', 'paid'], align: 'right', boldTotal: true },
          footer: {
            thankYouText: 'Happy Learning! Visit Vidya Pustak Kendra again.',
            termsText: 'Textbooks checked at counter cannot be returned.',
            showUpiQr: true,
            qrPosition: 'center',
            showSignatureLine: false,
          },
          style: { fontFamily: 'mono', baseFontSize: 11, divider: 'dashed' },
        },
      },
      {
        idSuffix: 'tpl-stationery-58',
        name: 'Compact 58mm',
        paperSize: '58mm',
        configJson: {
          header: {
            showLogo: false,
            logoPosition: 'center',
            shopNameAlign: 'center',
            showAddress: true,
            showPhone: true,
            showGstin: false,
            tagline: 'Cash Memo',
          },
          meta: { fields: ['billNo', 'date'], layout: 'stacked' },
          itemsTable: {
            columns: [
              { key: 'name', label: 'Item', widthPercent: 54, align: 'left', visible: true },
              { key: 'qty', label: 'Qty', widthPercent: 16, align: 'center', visible: true },
              { key: 'amount', label: 'Amt', widthPercent: 30, align: 'right', visible: true },
            ],
            showBorders: false,
            headerStyle: 'bold',
          },
          totals: { rows: ['subtotal', 'total'], align: 'right', boldTotal: true },
          footer: {
            thankYouText: 'Thank you!',
            termsText: 'E.&O.E.',
            showUpiQr: false,
            qrPosition: 'center',
            showSignatureLine: false,
          },
          style: { fontFamily: 'mono', baseFontSize: 10, divider: 'dashed' },
        },
      },
      {
        idSuffix: 'tpl-stationery-a4',
        name: 'Institutional GST A4',
        paperSize: 'A4',
        configJson: {
          header: {
            showLogo: true,
            logoPosition: 'left',
            shopNameAlign: 'left',
            showAddress: true,
            showPhone: true,
            showGstin: true,
            tagline: 'Institutional & School Bulk Supply Invoice',
          },
          meta: { fields: ['billNo', 'date', 'customer', 'phone', 'cashier'], layout: 'row' },
          itemsTable: {
            columns: [
              { key: 'sno', label: 'Sr.', widthPercent: 8, align: 'center', visible: true },
              { key: 'name', label: 'Item Description', widthPercent: 38, align: 'left', visible: true },
              { key: 'qty', label: 'Qty', widthPercent: 10, align: 'right', visible: true },
              { key: 'unit', label: 'Unit', widthPercent: 12, align: 'center', visible: true },
              { key: 'rate', label: 'Rate', widthPercent: 15, align: 'right', visible: true },
              { key: 'amount', label: 'Amount', widthPercent: 17, align: 'right', visible: true },
            ],
            showBorders: true,
            headerStyle: 'filled',
          },
          totals: { rows: ['subtotal', 'discount', 'gst', 'total', 'paid', 'balance'], align: 'right', boldTotal: true },
          footer: {
            thankYouText: 'Thank you for partnering with Vidya Pustak Kendra.',
            termsText: '15-day credit terms for approved educational institutions.',
            showUpiQr: true,
            qrPosition: 'left',
            showSignatureLine: true,
          },
          style: { fontFamily: 'sans', baseFontSize: 12, divider: 'solid' },
        },
      },
    ];
  }

  return [
    {
      idSuffix: 'tpl-gym-80',
      name: 'Membership Thermal 80mm',
      paperSize: '80mm',
      configJson: {
        header: {
          showLogo: true,
          logoPosition: 'center',
          shopNameAlign: 'center',
          showAddress: true,
          showPhone: true,
          showGstin: true,
          tagline: 'Strength · Conditioning · Community',
        },
        meta: { fields: ['billNo', 'date', 'customer', 'phone', 'cashier'], layout: 'row' },
        itemsTable: {
          columns: [
            { key: 'plan', label: 'Membership Plan', widthPercent: 38, align: 'left', visible: true },
            { key: 'validity', label: 'Validity', widthPercent: 38, align: 'left', visible: true },
            { key: 'amount', label: 'Fee', widthPercent: 24, align: 'right', visible: true },
          ],
          showBorders: false,
          headerStyle: 'underlined',
        },
        totals: { rows: ['subtotal', 'discount', 'gst', 'total', 'paid', 'balance'], align: 'right', boldTotal: true },
        footer: {
          thankYouText: 'Stay consistent! See you on the gym floor.',
          termsText: 'Membership is non-transferable. Carry clean training shoes.',
          showUpiQr: true,
          qrPosition: 'center',
          showSignatureLine: false,
        },
        style: { fontFamily: 'sans', baseFontSize: 11, divider: 'dashed' },
      },
    },
    {
      idSuffix: 'tpl-gym-58',
      name: 'Compact Slip 58mm',
      paperSize: '58mm',
      configJson: {
        header: {
          showLogo: false,
          logoPosition: 'center',
          shopNameAlign: 'center',
          showAddress: true,
          showPhone: true,
          showGstin: false,
          tagline: 'Fee Receipt',
        },
        meta: { fields: ['billNo', 'date', 'customer'], layout: 'stacked' },
        itemsTable: {
          columns: [
            { key: 'plan', label: 'Plan', widthPercent: 45, align: 'left', visible: true },
            { key: 'validity', label: 'Valid', widthPercent: 30, align: 'left', visible: true },
            { key: 'amount', label: 'Fee', widthPercent: 25, align: 'right', visible: true },
          ],
          showBorders: false,
          headerStyle: 'bold',
        },
        totals: { rows: ['total', 'paid'], align: 'right', boldTotal: true },
        footer: {
          thankYouText: 'Keep pushing!',
          termsText: 'Non-refundable fee.',
          showUpiQr: false,
          qrPosition: 'center',
          showSignatureLine: false,
        },
        style: { fontFamily: 'mono', baseFontSize: 10, divider: 'dashed' },
      },
    },
    {
      idSuffix: 'tpl-gym-a5',
      name: 'Annual Tax Receipt A5',
      paperSize: 'A5',
      configJson: {
        header: {
          showLogo: true,
          logoPosition: 'left',
          shopNameAlign: 'left',
          showAddress: true,
          showPhone: true,
          showGstin: true,
          tagline: 'Official Membership Fee Receipt',
        },
        meta: { fields: ['billNo', 'date', 'customer', 'phone', 'cashier'], layout: 'row' },
        itemsTable: {
          columns: [
            { key: 'sno', label: '#', widthPercent: 8, align: 'center', visible: true },
            { key: 'plan', label: 'Plan Name', widthPercent: 32, align: 'left', visible: true },
            { key: 'validity', label: 'Validity Period', widthPercent: 38, align: 'left', visible: true },
            { key: 'amount', label: 'Amount (₹)', widthPercent: 22, align: 'right', visible: true },
          ],
          showBorders: true,
          headerStyle: 'filled',
        },
        totals: { rows: ['subtotal', 'discount', 'gst', 'total', 'paid', 'balance'], align: 'right', boldTotal: true },
        footer: {
          thankYouText: 'Welcome to the IronCore Fitness family!',
          termsText: 'Medical clearance advised before high-intensity training.',
          showUpiQr: true,
          qrPosition: 'left',
          showSignatureLine: true,
        },
        style: { fontFamily: 'sans', baseFontSize: 12, divider: 'solid' },
      },
    },
  ];
}

export const DEMO_BUSINESSES = [
  {
    id: 'biz-demo-kirana',
    businessName: 'Sharma General Store',
    ownerName: 'Ramesh Sharma',
    phone: '+91 98220 45120',
    city: 'Pune, Maharashtra',
    address: 'Shop 14, Paud Road, Kothrud, Pune 411038',
    gstin: '27AABCS4921M1Z4',
    upiId: 'sharmageneral@okicici',
    businessType: 'kirana' as BusinessType,
    features: { homeDelivery: true, udhaar: true, upi: true },
    defaultTemplateId: 'tpl-kirana-80',
    phoneNumberId: 'demo-phone-kirana',
  },
  {
    id: 'biz-demo-clothing',
    businessName: 'Vastra Boutique & Apparel',
    ownerName: 'Ramesh Sharma',
    phone: '+91 98231 77410',
    city: 'Pune, Maharashtra',
    address: '1182, Fergusson College Road, Shivajinagar, Pune 411004',
    gstin: '27AADCV8812L1Z9',
    upiId: 'vastraboutique@ybl',
    businessType: 'clothing' as BusinessType,
    features: { sizeVariants: true, colourVariants: true, reservations: false },
    defaultTemplateId: 'tpl-clothing-80',
    phoneNumberId: 'demo-phone-clothing',
  },
  {
    id: 'biz-demo-stationery',
    businessName: 'Vidya Pustak Kendra',
    ownerName: 'Ramesh Sharma',
    phone: '+91 94220 31984',
    city: 'Pune, Maharashtra',
    address: '642, Narayan Peth, Laxmi Road, Pune 411030',
    gstin: '27AAFCV3104P1Z2',
    upiId: 'vidyapustak@okhdfcbank',
    businessType: 'stationery' as BusinessType,
    features: { bulkOrders: true, books: true, schoolPackages: true },
    defaultTemplateId: 'tpl-stationery-80',
    phoneNumberId: 'demo-phone-stationery',
  },
  {
    idSuffix: 'gym',
    id: 'biz-demo-gym',
    businessName: 'IronCore Fitness Studio',
    ownerName: 'Ramesh Sharma',
    phone: '+91 97654 22890',
    city: 'Pune, Maharashtra',
    address: '3rd Floor, Balewadi High Street, Baner, Pune 411045',
    gstin: '27AABCI6509Q1Z8',
    upiId: 'ironcorefit@paytm',
    businessType: 'gym' as BusinessType,
    features: { groupClasses: true, trialSessions: true },
    defaultTemplateId: 'tpl-gym-80',
    phoneNumberId: 'demo-phone-gym',
  },
];

export const DEMO_KIRANA_PRODUCTS = [
  { id: 'k-01', name: 'Aashirvaad Shudh Chakki Atta', category: 'Staples & Grains', price: 295, stock: 28, unit: '5 kg bag', reorderLevel: 10, emoji: '🌾', aliases: ['atta', 'wheat flour'] },
  { id: 'k-02', name: 'Tata Salt Iodised', category: 'Staples & Grains', price: 28, stock: 64, unit: '1 kg pack', reorderLevel: 20, emoji: '🧂', aliases: ['salt', 'namak'] },
  { id: 'k-03', name: 'Amul Taaza Toned Milk', category: 'Dairy & Bakery', price: 27, stock: 8, unit: '500 ml', reorderLevel: 25, emoji: '🥛', aliases: ['milk', 'doodh'] },
  { id: 'k-04', name: 'Fortune Sunlite Refined Oil', category: 'Oils & Ghee', price: 148, stock: 19, unit: '1 L pouch', reorderLevel: 12, emoji: '🌻', aliases: ['oil', 'sunflower oil'] },
  { id: 'k-05', name: 'Toor Dal Unpolished', category: 'Staples & Grains', price: 165, stock: 6, unit: '1 kg pack', reorderLevel: 15, emoji: '🫘', aliases: ['toor dal', 'dal'] },
  { id: 'k-06', name: 'Maggi 2-Minute Masala Noodles', category: 'Snacks & Instant', price: 56, stock: 42, unit: '4-pack', reorderLevel: 15, emoji: '🍜', aliases: ['maggi', 'noodles'] },
  { id: 'k-07', name: 'Parle-G Original Glucose Biscuits', category: 'Snacks & Instant', price: 10, stock: 95, unit: '100 g', reorderLevel: 30, emoji: '🍪', aliases: ['parle g', 'biscuits'] },
  { id: 'k-08', name: 'Bru Instant Coffee Jar', category: 'Beverages', price: 195, stock: 14, unit: '100 g', reorderLevel: 8, emoji: '☕', aliases: ['coffee'] },
  { id: 'k-09', name: 'Surf Excel Easy Wash Detergent', category: 'Home Care', price: 132, stock: 22, unit: '1 kg', reorderLevel: 10, emoji: '🧺', aliases: ['detergent', 'surf'] },
  { id: 'k-10', name: 'Dettol Original Bathing Soap', category: 'Personal Care', price: 144, stock: 18, unit: '4-pack', reorderLevel: 10, emoji: '🧼', aliases: ['soap', 'dettol'] },
  { id: 'k-11', name: 'Colgate Strong Teeth Paste', category: 'Personal Care', price: 98, stock: 31, unit: '200 g', reorderLevel: 12, emoji: '🪥', aliases: ['toothpaste'] },
  { id: 'k-12', name: 'Brooke Bond Red Label Tea', category: 'Beverages', price: 265, stock: 5, unit: '500 g', reorderLevel: 12, emoji: '🫖', aliases: ['tea', 'chai'] },
  { id: 'k-13', name: 'India Gate Basmati Rice Rozana', category: 'Staples & Grains', price: 485, stock: 16, unit: '5 kg bag', reorderLevel: 8, emoji: '🍚', aliases: ['rice', 'basmati'] },
  { id: 'k-14', name: 'Haldiram Aloo Bhujia', category: 'Snacks & Instant', price: 55, stock: 29, unit: '200 g', reorderLevel: 12, emoji: '🥨', aliases: ['bhujia', 'namkeen'] },
  { id: 'k-15', name: 'Amul Pasteurised Butter', category: 'Dairy & Bakery', price: 58, stock: 4, unit: '100 g', reorderLevel: 15, emoji: '🧈', aliases: ['butter'] },
  { id: 'k-16', name: 'Kolhapur Thin Poha', category: 'Staples & Grains', price: 62, stock: 24, unit: '1 kg', reorderLevel: 10, emoji: '🥣', aliases: ['poha'] },
  { id: 'k-17', name: 'Rajdhani Chana Besan', category: 'Staples & Grains', price: 78, stock: 19, unit: '500 g', reorderLevel: 10, emoji: '🟡', aliases: ['besan'] },
  { id: 'k-18', name: 'Madhur Pure Sugar', category: 'Staples & Grains', price: 49, stock: 38, unit: '1 kg', reorderLevel: 15, emoji: '🧊', aliases: ['sugar', 'shakkar'] },
  { id: 'k-19', name: 'Everest Garam Masala', category: 'Spices & Masala', price: 84, stock: 7, unit: '100 g', reorderLevel: 12, emoji: '🌶️', aliases: ['garam masala', 'masala'] },
  { id: 'k-20', name: 'Britannia Good Day Cashew', category: 'Snacks & Instant', price: 40, stock: 46, unit: '200 g', reorderLevel: 15, emoji: '🍪', aliases: ['good day'] },
  { id: 'k-21', name: 'Vim Lemon Dishwash Gel', category: 'Home Care', price: 115, stock: 17, unit: '500 ml', reorderLevel: 10, emoji: '🍋', aliases: ['vim', 'dishwash'] },
  { id: 'k-22', name: 'Cadbury Dairy Milk Silk', category: 'Snacks & Instant', price: 85, stock: 21, unit: '60 g', reorderLevel: 10, emoji: '🍫', aliases: ['chocolate'] },
  { id: 'k-23', name: 'Saffola Rolled Oats', category: 'Staples & Grains', price: 199, stock: 9, unit: '1 kg', reorderLevel: 8, emoji: '🥣', aliases: ['oats'] },
  { id: 'k-24', name: 'Lifebuoy Total Handwash Refill', category: 'Personal Care', price: 109, stock: 14, unit: '750 ml', reorderLevel: 8, emoji: '🧴', aliases: ['handwash'] },
  { id: 'k-25', name: 'Paper Boat Aamras', category: 'Beverages', price: 35, stock: 3, unit: '250 ml', reorderLevel: 18, emoji: '🥭', aliases: ['aamras', 'juice'] },
];

export const DEMO_CLOTHING_PRODUCTS = [
  {
    id: 'c-01', name: 'FabCotton Lucknowi Kurta', category: 'Ethnic Wear', price: 1299, stock: 22, unit: 'pcs', reorderLevel: 8, emoji: '👘', sku: 'VAS-ETN-101',
    variants: [
      { id: 'c-01-s-wht', size: 'S', colour: 'Ivory White', colourHex: '#f8fafc', stock: 4 },
      { id: 'c-01-m-wht', size: 'M', colour: 'Ivory White', colourHex: '#f8fafc', stock: 7 },
      { id: 'c-01-l-nvy', size: 'L', colour: 'Indigo Navy', colourHex: '#1e3a8a', stock: 6 },
      { id: 'c-01-xl-nvy', size: 'XL', colour: 'Indigo Navy', colourHex: '#1e3a8a', stock: 5 },
    ],
  },
  {
    id: 'c-02', name: 'Linen Mandarin Collar Shirt', category: 'Shirts', price: 1499, stock: 15, unit: 'pcs', reorderLevel: 8, emoji: '👔', sku: 'VAS-SHT-204',
    variants: [
      { id: 'c-02-s-oli', size: 'S', colour: 'Olive Sage', colourHex: '#65a30d', stock: 2 },
      { id: 'c-02-m-oli', size: 'M', colour: 'Olive Sage', colourHex: '#65a30d', stock: 6 },
      { id: 'c-02-l-sky', size: 'L', colour: 'Powder Blue', colourHex: '#60a5fa', stock: 5 },
      { id: 'c-02-xl-sky', size: 'XL', colour: 'Powder Blue', colourHex: '#60a5fa', stock: 2 },
    ],
  },
  {
    id: 'c-03', name: 'Slim Tapered Indigo Denim', category: 'Bottomwear', price: 1899, stock: 9, unit: 'pcs', reorderLevel: 10, emoji: '👖', sku: 'VAS-DEN-309',
    variants: [
      { id: 'c-03-s-ind', size: 'S', colour: 'Raw Indigo', colourHex: '#1e293b', stock: 1 },
      { id: 'c-03-m-ind', size: 'M', colour: 'Raw Indigo', colourHex: '#1e293b', stock: 3 },
      { id: 'c-03-l-chr', size: 'L', colour: 'Charcoal Wash', colourHex: '#475569', stock: 3 },
      { id: 'c-03-xl-chr', size: 'XL', colour: 'Charcoal Wash', colourHex: '#475569', stock: 2 },
    ],
  },
  {
    id: 'c-04', name: 'Paithani Border Silk Saree', category: 'Sarees', price: 4490, stock: 7, unit: 'pcs', reorderLevel: 5, emoji: '🥻', sku: 'VAS-SAR-412',
    variants: [
      { id: 'c-04-f-mrn', size: 'Free', colour: 'Maroon Gold', colourHex: '#9f1239', stock: 4 },
      { id: 'c-04-f-emr', size: 'Free', colour: 'Peacock Green', colourHex: '#047857', stock: 3 },
    ],
  },
  {
    id: 'c-05', name: 'Supima Cotton Polo T-Shirt', category: 'Casuals', price: 899, stock: 28, unit: 'pcs', reorderLevel: 10, emoji: '👕', sku: 'VAS-TEE-118',
    variants: [
      { id: 'c-05-s-blk', size: 'S', colour: 'Jet Black', colourHex: '#0f172a', stock: 6 },
      { id: 'c-05-m-blk', size: 'M', colour: 'Jet Black', colourHex: '#0f172a', stock: 9 },
      { id: 'c-05-l-bur', size: 'L', colour: 'Burgundy', colourHex: '#881337', stock: 8 },
      { id: 'c-05-xl-bur', size: 'XL', colour: 'Burgundy', colourHex: '#881337', stock: 5 },
    ],
  },
  {
    id: 'c-06', name: 'Anarkali Printed Kurti Set', category: 'Ethnic Wear', price: 2150, stock: 6, unit: 'set', reorderLevel: 8, emoji: '👗', sku: 'VAS-ETN-502',
    variants: [
      { id: 'c-06-s-mst', size: 'S', colour: 'Mustard Ochre', colourHex: '#d97706', stock: 1 },
      { id: 'c-06-m-mst', size: 'M', colour: 'Mustard Ochre', colourHex: '#d97706', stock: 2 },
      { id: 'c-06-l-ros', size: 'L', colour: 'Dusty Rose', colourHex: '#e11d48', stock: 2 },
      { id: 'c-06-xl-ros', size: 'XL', colour: 'Dusty Rose', colourHex: '#e11d48', stock: 1 },
    ],
  },
  {
    id: 'c-07', name: 'Stretch Chino Trousers', category: 'Bottomwear', price: 1599, stock: 19, unit: 'pcs', reorderLevel: 8, emoji: '🩳', sku: 'VAS-BTM-601',
    variants: [
      { id: 'c-07-m-khk', size: 'M', colour: 'Sand Khaki', colourHex: '#d6d3d1', stock: 7 },
      { id: 'c-07-l-khk', size: 'L', colour: 'Sand Khaki', colourHex: '#d6d3d1', stock: 6 },
      { id: 'c-07-xl-nvy', size: 'XL', colour: 'Midnight Blue', colourHex: '#1e3a8a', stock: 6 },
    ],
  },
  {
    id: 'c-08', name: 'Handloom Dupatta Stole', category: 'Accessories', price: 649, stock: 14, unit: 'pcs', reorderLevel: 6, emoji: '🧣', sku: 'VAS-ACC-701',
    variants: [
      { id: 'c-08-f-crl', size: 'Free', colour: 'Coral Terracotta', colourHex: '#ea580c', stock: 8 },
      { id: 'c-08-f-tel', size: 'Free', colour: 'Teal Mist', colourHex: '#0d9488', stock: 6 },
    ],
  },
];

export const DEMO_STATIONERY_PRODUCTS = [
  { id: 's-01', name: 'Classmate Long Notebook 172p', category: 'Notebooks', price: 65, stock: 180, unit: 'pcs', reorderLevel: 50, emoji: '📓', aliases: ['notebook', 'register'] },
  { id: 's-02', name: 'JK Copier A4 Paper 75 GSM', category: 'Paper & Reams', price: 310, stock: 24, unit: 'ream (500)', reorderLevel: 15, emoji: '📄', aliases: ['a4 paper', 'ream'] },
  { id: 's-03', name: 'Reynolds Trimax Gel Pen Blue', category: 'Writing', price: 50, stock: 92, unit: 'pcs', reorderLevel: 30, emoji: '🖊️', aliases: ['pen', 'gel pen'] },
  { id: 's-04', name: 'Camlin Scholar Geometry Box', category: 'School Kits', price: 145, stock: 9, unit: 'box', reorderLevel: 15, emoji: '📐', aliases: ['geometry box'] },
  { id: 's-05', name: 'Faber-Castell 24 Colour Pencils', category: 'Art Supplies', price: 240, stock: 18, unit: 'pack', reorderLevel: 10, emoji: '🖍️', aliases: ['colour pencils'] },
  { id: 's-06', name: 'NCERT Class 10 Maths Textbook', category: 'Textbooks', price: 165, stock: 12, unit: 'book', reorderLevel: 20, emoji: '📘', aliases: ['maths book', 'ncert'] },
  { id: 's-07', name: 'Camlin Whiteboard Marker Set (4)', category: 'Office Supplies', price: 120, stock: 34, unit: 'pack', reorderLevel: 12, emoji: '🖍️', aliases: ['marker'] },
  { id: 's-08', name: 'Kangaro No.10 Stapler + Pins', category: 'Office Supplies', price: 95, stock: 28, unit: 'set', reorderLevel: 10, emoji: '📎', aliases: ['stapler'] },
  { id: 's-09', name: 'Navneet Youva A4 Spiral Register', category: 'Notebooks', price: 140, stock: 64, unit: 'pcs', reorderLevel: 20, emoji: '📒', aliases: ['spiral register'] },
  { id: 's-10', name: 'Fevicol MR Squeeze Bottle 200g', category: 'Art Supplies', price: 85, stock: 7, unit: 'bottle', reorderLevel: 15, emoji: '🧴', aliases: ['fevicol', 'glue'] },
  { id: 's-11', name: '3M Post-it Sticky Notes Pad', category: 'Office Supplies', price: 110, stock: 41, unit: 'pack', reorderLevel: 15, emoji: '🗒️', aliases: ['sticky notes'] },
  { id: 's-12', name: 'Wildcraft 28L School Backpack', category: 'School Kits', price: 1199, stock: 8, unit: 'pcs', reorderLevel: 6, emoji: '🎒', aliases: ['backpack', 'school bag'] },
];
