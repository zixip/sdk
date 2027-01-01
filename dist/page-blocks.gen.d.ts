/** A page's look: a palette preset, brand color, button shape and fill, font, header layout and favicon. */
export type PageTheme = {
    preset: "paper" | "night" | "teal" | "sand" | "forest" | "berry" | "ocean" | "sunset" | "mono" | "lavender" | "mint" | "midnight" | "coral" | "slate";
    /** A hex color, #RRGGBB. */
    brand?: string;
    button?: "rounded" | "pill" | "square";
    fill?: "solid" | "outline" | "shadow" | "glass";
    font?: "system" | "serif" | "rounded" | "mono";
    header?: "illustrated" | "centered" | "left" | "banner";
    coverArt?: "valley" | "grove" | "coast" | "arcade" | "bloom" | "prism" | "tide" | "flare" | "fold";
    coverHeight?: "short" | "medium" | "tall";
    avatarStyle?: "circle" | "rounded" | "square" | "logo" | "hidden";
    showDetails?: boolean;
    cardStyle?: "soft" | "flat" | "outline" | "shadow";
    cardCorners?: "square" | "small" | "rounded";
    spacing?: "compact" | "regular" | "spacious";
    singleColumn?: boolean;
    icon?: {
        type: "photo";
    } | {
        type: "image";
        /** A UUID (an uploaded asset or an Inventory product). */
        asset: string;
    } | {
        type: "emoji";
        /** 1–16 characters. */
        emoji: string;
    } | {
        type: "initials";
        /** 1–2 characters. */
        text: string;
    };
    background?: {
        type: "color";
        /** A hex color, #RRGGBB. */
        color: string;
    } | {
        type: "gradient";
        /** A hex color, #RRGGBB. */
        from: string;
        /** A hex color, #RRGGBB. */
        to: string;
        /** 0–360. */
        angle?: number;
    } | {
        type: "image";
        /** A UUID (an uploaded asset or an Inventory product). */
        asset: string;
        tone?: "dark" | "light";
        blur?: boolean;
    } | {
        type: "pattern";
        pattern: "dots" | "grid" | "diagonal" | "waves";
        /** A hex color, #RRGGBB. */
        color?: string;
    };
    /** A hex color, #RRGGBB. */
    buttonColor?: string;
    headingFont?: "system" | "serif" | "rounded" | "mono" | "inter" | "dm-sans" | "manrope" | "montserrat" | "outfit" | "nunito" | "space-grotesk" | "oswald" | "playfair-display" | "lora" | "fraunces" | "caveat";
    bodyFont?: "system" | "serif" | "rounded" | "mono" | "inter" | "dm-sans" | "manrope" | "montserrat" | "outfit" | "nunito" | "space-grotesk" | "oswald" | "playfair-display" | "lora" | "fraunces" | "caveat";
};
/** A decorative section cover. Choose an illustration or a photo asset. A saved crop belongs to the photo. */
export type PageBlockCover = {
    art?: "valley" | "grove" | "coast" | "arcade" | "bloom" | "prism" | "tide" | "flare" | "fold";
    /** A UUID (an uploaded asset or an Inventory product). */
    photo?: string;
    crop?: {
        /** 0–100. */
        x: number;
        /** 0–100. */
        y: number;
        /** 100–250. */
        zoom: number;
    };
    height?: "short" | "medium" | "tall";
};
/** Search and sharing. */
export type PageSeo = {
    /** Up to 70 characters. */
    title: string;
    /** Up to 160 characters. */
    description: string;
    image: string | null;
    noindex?: boolean;
};
/** `type: 'header'` props. */
export type HeaderBlockProps = {
    /** 1–80 characters. */
    name: string;
    /** Up to 300 characters. */
    bio: string;
    avatar: string | null;
    cover?: string | null;
    coverCrop?: {
        /** 0–100. */
        x: number;
        /** 0–100. */
        y: number;
        /** 100–250. */
        zoom: number;
    };
    coverGradient?: {
        /** A hex color, #RRGGBB. */
        from: string;
        /** A hex color, #RRGGBB. */
        to: string;
        /** 0–360. */
        angle?: number;
    };
};
/** `type: 'links'` props. */
export type LinksBlockProps = {
    /** Up to 80 characters. */
    title?: string;
    layout?: "list" | "grid";
    collapsed?: boolean;
    /** Up to 30. */
    items: {
        id?: string;
        /** 1–80 characters. */
        label: string;
        /** An https address, tel:+573001234567 (a Call button) or mailto:name@example.com (an Email button). */
        url: string;
        thumb?: string | null;
        featured?: boolean;
        from?: string;
        until?: string;
        countdown?: boolean;
        icon?: "link" | "globe" | "shopping-bag" | "shopping-cart" | "gift" | "tag" | "ticket" | "calendar" | "mail" | "phone" | "map-pin" | "music" | "play" | "camera" | "image" | "book-open" | "newspaper" | "mic" | "heart" | "star" | "sparkles" | "rocket" | "graduation-cap" | "briefcase" | "coffee" | "utensils" | "download" | "file-text" | "message-circle" | "users" | "megaphone" | "headphones";
        animate?: "wiggle" | "pulse" | "shimmer";
        style?: "button" | "card";
        /** Up to 200 characters. */
        note?: string;
        /** 1–40 characters. */
        code?: string;
    }[];
};
/** `type: 'banner'` props. */
export type BannerBlockProps = {
    image?: string | null;
    gradient?: {
        /** A hex color, #RRGGBB. */
        from: string;
        /** A hex color, #RRGGBB. */
        to: string;
        /** 0–360. */
        angle?: number;
    };
    /** Up to 80 characters. */
    title: string;
    /** Up to 300 characters. */
    text: string;
    button?: {
        /** 1–40 characters. */
        label: string;
        /** An https address, tel:+573001234567 (a Call button) or mailto:name@example.com (an Email button). */
        url: string;
    };
    from?: string;
    until?: string;
};
/** `type: 'text'` props. */
export type TextBlockProps = {
    /** Up to 80 characters. */
    title: string;
    /** 1–3000 characters. */
    body: string;
};
/** `type: 'image'` props. */
export type ImageBlockProps = {
    /** A UUID (an uploaded asset or an Inventory product). */
    asset: string;
    /** Up to 300 characters. */
    alt: string;
    href: "" | string;
};
/** `type: 'menu'` props. */
export type MenuBlockProps = {
    /** Up to 80 characters. */
    title: string;
    /** Up to 30. */
    sections: {
        /** Up to 80 characters. */
        name: string;
        /** Up to 200 characters. */
        note?: string;
        /** Up to 80. */
        items: {
            /** 1–80 characters. */
            name: string;
            /** Up to 24 characters. */
            price: string;
            /** Up to 300 characters. */
            note: string;
            photo?: string | null;
            /** Up to 8. */
            variants?: {
                /** 1–40 characters. */
                name: string;
                /** Up to 24 characters. */
                price: string;
            }[];
            /** Up to 24. */
            tags?: ("vegetarian" | "vegan" | "gluten_free" | "dairy_free" | "spicy" | "contains_nuts" | "popular" | "new" | "egg" | "fish" | "crustaceans" | "molluscs" | "soy" | "celery" | "mustard" | "sesame" | "sulphites" | "lupin" | "peanuts" | "milk" | "cereals_gluten")[];
            soldOut?: boolean;
            soldOutUntil?: string;
            /** 0–9999. */
            calories?: number;
            /** A UUID (an uploaded asset or an Inventory product). */
            productId?: string;
        }[];
        columns?: 1 | 2;
    }[];
    order?: {
        /** A phone number in E.164 (+573001234567). */
        whatsapp: string;
        via?: "whatsapp" | "sms";
        /** Up to 200 characters. */
        message?: string;
    };
    /** Up to 300 characters. */
    message?: string;
    /** Up to 5. */
    hide?: ("photos" | "descriptions" | "labels" | "prices" | "calories")[];
};
/** `type: 'file'` props. */
export type FileBlockProps = {
    /** A UUID (an uploaded asset or an Inventory product). */
    asset: string;
    /** 1–80 characters. */
    label: string;
};
/** `type: 'wifi'` props. */
export type WifiBlockProps = {
    /** 1–32 characters. */
    ssid: string;
    /** Up to 63 characters. */
    password: string;
    security: "wpa" | "wep" | "open";
};
/** `type: 'payment'` props. */
export type PaymentBlockProps = {
    /** Up to 80 characters. */
    title: string;
    /** Up to 10. */
    methods: {
        kind: "breb" | "nequi" | "daviplata" | "bank" | "other";
        /** Up to 60 characters. */
        label: string;
        /** 1–64 characters. */
        value: string;
        /** Up to 80 characters. */
        holder: string;
    }[];
};
/** `type: 'contact'` props. */
export type ContactBlockProps = {
    /** 1–80 characters. */
    name: string;
    /** Up to 80 characters. */
    org: string;
    /** Up to 80 characters. */
    role: string;
    phone: "" | string;
    email: "" | string;
    url: "" | string;
    showCard?: boolean;
    exchange?: boolean;
    /** Up to 200 characters. */
    address?: string;
    /** Up to 10. */
    socials?: {
        network: "instagram" | "tiktok" | "youtube" | "x" | "facebook" | "linkedin" | "whatsapp" | "telegram" | "spotify" | "github" | "twitch" | "pinterest" | "threads" | "snapchat" | "email" | "website";
        url: string;
    }[];
};
/** `type: 'hours'` props. */
export type HoursBlockProps = {
    /** Up to 80 characters. */
    title: string;
    /** 1–64 characters. */
    tz: string;
    /** Up to 7. */
    week: {
        from: string;
        to: string;
    }[][];
    /** Up to 200 characters. */
    note: string;
};
/** `type: 'form'` props. */
export type FormBlockProps = {
    /** Up to 80 characters. */
    title: string;
    /** Up to 300 characters. */
    intro: string;
    /** Up to 12. */
    fields: {
        id: string;
        kind: "name" | "email" | "phone" | "text" | "longtext" | "choice" | "date" | "number" | "url" | "checkbox" | "rating" | "file" | "signature";
        /** 1–80 characters. */
        label: string;
        required: boolean;
        /** Up to 12. */
        options: string[];
        /** Up to 200 characters. */
        description?: string;
        multiple?: boolean;
        /** 3–10. */
        scale?: number;
        other?: boolean;
        shuffle?: boolean;
        /** 1–12. */
        minPicks?: number;
        /** 1–12. */
        maxPicks?: number;
        showIf?: {
            field: string;
            /** 1–80 characters. */
            is: string;
        } | null;
        saveTo?: "company" | "jobTitle" | "website" | "addressLine" | "city" | "region" | "postalCode" | "country" | "birthday" | "language" | "about" | "instagram" | "linkedin" | "facebook" | "x" | "tiktok" | "youtube" | "telegram" | "custom" | "newsletter";
        /** Up to 4. */
        accept?: ("image" | "pdf" | "document" | "spreadsheet")[];
    }[];
    /** Up to 40 characters. */
    submit: string;
    /** Up to 200 characters. */
    success: string;
    /** Up to 300 characters. */
    consent: string;
    layout?: "list" | "steps";
    /** Up to 40 characters. */
    start?: string;
    redirect?: "" | string;
    closesAt?: "" | string;
    /** 0–100000. */
    limit?: number;
    /** Up to 5. */
    hidden?: string[];
    open?: boolean;
    /** Up to 200 characters. */
    closedMessage?: string;
    /** Up to 5. */
    endings?: {
        showIf: {
            field: string;
            /** 1–80 characters. */
            is: string;
        };
        /** Up to 200 characters. */
        message: string;
        redirect: "" | string;
    }[];
};
/** `type: 'social'` props. */
export type SocialBlockProps = {
    /** Up to 16. */
    items: {
        network: "instagram" | "tiktok" | "youtube" | "x" | "facebook" | "linkedin" | "whatsapp" | "telegram" | "spotify" | "github" | "twitch" | "pinterest" | "threads" | "snapchat" | "email" | "website";
        url: string;
    }[];
};
/** `type: 'whatsapp'` props. */
export type WhatsappBlockProps = {
    /** A phone number in E.164 (+573001234567). */
    number: string;
    /** Up to 500 characters. */
    message: string;
    /** Up to 60 characters. */
    label: string;
};
/** `type: 'video'` props. */
export type VideoBlockProps = {
    /** An http(s) address. Up to 2048 characters. */
    url: string;
    /** 1–100 characters. */
    title: string;
    thumb: string | null;
};
/** `type: 'music'` props. */
export type MusicBlockProps = {
    /** An http(s) address. Up to 2048 characters. */
    url: string;
    /** 1–100 characters. */
    title: string;
    /** Up to 80 characters. */
    artist: string;
    cover: string | null;
};
/** `type: 'faq'` props. */
export type FaqBlockProps = {
    /** Up to 80 characters. */
    title: string;
    /** Up to 30. */
    items: {
        /** 1–200 characters. */
        q: string;
        /** 1–2000 characters. */
        a: string;
    }[];
};
/** `type: 'product'` props. */
export type ProductBlockProps = {
    image: string | null;
    /** 1–80 characters. */
    name: string;
    /** Up to 24 characters. */
    price: string;
    /** Up to 500 characters. */
    description: string;
    url: "" | string;
    /** Up to 40 characters. */
    cta: string;
    /** A UUID (an uploaded asset or an Inventory product). */
    productId?: string;
    soldOut?: boolean;
};
/** `type: 'shop'` props. */
export type ShopBlockProps = {
    /** Up to 80 characters. */
    title: string;
    /** Up to 300 characters. */
    intro: string;
    source: "all" | "category" | "items";
    /** Up to 80 characters. */
    category: string;
    /** Up to 200. */
    productIds: string[];
    checkout: {
        via: "whatsapp";
        /** A phone number in E.164 (+573001234567). */
        whatsapp: string;
    } | {
        via: "sms";
        /** A phone number in E.164 (+573001234567). */
        phone: string;
    } | {
        via: "link";
        /** An http(s) address. Up to 2048 characters. */
        url: string;
    } | {
        via: "email";
        /** An email address. Up to 254 characters. */
        email: string;
    };
    /** Up to 200 characters. */
    message: string;
    contact: "none" | "optional" | "required";
    /** Up to 200. */
    items?: {
        /** A UUID (an uploaded asset or an Inventory product). */
        id: string;
        /** 1–200 characters. */
        name: string;
        /** Up to 40 characters. */
        price: string;
        amount: number | null;
        currency: string;
        /** 0–4. */
        digits?: number;
        /** Up to 300 characters. */
        description: string;
        image: string | null;
        /** Up to 80 characters. */
        category: string;
        available: boolean;
        few?: boolean;
        /** An http(s) address. Up to 2048 characters. */
        url?: string;
    }[];
};
/** `type: 'booking'` props. */
export type BookingBlockProps = {
    /** Up to 80 characters. */
    title: string;
    /** Up to 300 characters. */
    intro: string;
    /** Up to 50. */
    serviceIds: string[];
    pickStaff: boolean;
    phone: "none" | "optional" | "required";
    /** A UUID (an uploaded asset or an Inventory product). */
    org?: string;
    /** 1–64 characters. */
    tz?: string;
    /** 1–365. */
    horizon?: number;
    /** Up to 50. */
    services?: {
        /** A UUID (an uploaded asset or an Inventory product). */
        id: string;
        /** 1–80 characters. */
        name: string;
        /** Up to 300 characters. */
        description: string;
        /** 5–480. */
        minutes: number;
        /** Up to 40 characters. */
        price: string;
        /** Up to 50. */
        staff: string[];
    }[];
    /** Up to 50. */
    staff?: {
        /** A UUID (an uploaded asset or an Inventory product). */
        id: string;
        /** Up to 80 characters. */
        name: string;
    }[];
};
/** `type: 'location'` props. */
export type LocationBlockProps = {
    /** Up to 80 characters. */
    title: string;
    /** 1–300 characters. */
    address: string;
    maps: "google" | "apple";
};
/** `type: 'reviews'` props. */
export type ReviewsBlockProps = {
    /** Up to 80 characters. */
    title: string;
    placeId: string;
    write: boolean;
};
/** `type: 'event'` props. */
export type EventBlockProps = {
    /** 1–100 characters. */
    title: string;
    start: string;
    end: "" | string;
    /** 1–64 characters. */
    tz: string;
    /** Up to 200 characters. */
    place: string;
    url: "" | string;
    /** Up to 500 characters. */
    note: string;
};
/** `type: 'divider'` props. */
export type DividerBlockProps = {};
/** `type: 'stats'` props. */
export type StatsBlockProps = {
    /** Up to 80 characters. */
    title: string;
    /** Up to 12. */
    items: {
        platform: "instagram" | "tiktok" | "youtube" | "x" | "facebook" | "linkedin" | "whatsapp" | "telegram" | "spotify" | "github" | "twitch" | "pinterest" | "threads" | "snapchat" | "email" | "website" | "other";
        /** 1–16 characters. */
        value: string;
        /** Up to 40 characters. */
        label: string;
    }[];
};
/** `type: 'rates'` props. */
export type RatesBlockProps = {
    /** Up to 80 characters. */
    title: string;
    /** Up to 20. */
    items: {
        /** 1–80 characters. */
        service: string;
        /** Up to 24 characters. */
        price: string;
        /** Up to 200 characters. */
        note: string;
    }[];
};
/** Every block type a page can hold. */
export type PageBlockType = 'header' | 'links' | 'banner' | 'text' | 'image' | 'menu' | 'file' | 'wifi' | 'payment' | 'contact' | 'hours' | 'form' | 'social' | 'whatsapp' | 'video' | 'music' | 'faq' | 'product' | 'shop' | 'booking' | 'location' | 'reviews' | 'event' | 'divider' | 'stats' | 'rates';
/** Each block type's props. */
export interface PageBlockPropsMap {
    header: HeaderBlockProps;
    links: LinksBlockProps;
    banner: BannerBlockProps;
    text: TextBlockProps;
    image: ImageBlockProps;
    menu: MenuBlockProps;
    file: FileBlockProps;
    wifi: WifiBlockProps;
    payment: PaymentBlockProps;
    contact: ContactBlockProps;
    hours: HoursBlockProps;
    form: FormBlockProps;
    social: SocialBlockProps;
    whatsapp: WhatsappBlockProps;
    video: VideoBlockProps;
    music: MusicBlockProps;
    faq: FaqBlockProps;
    product: ProductBlockProps;
    shop: ShopBlockProps;
    booking: BookingBlockProps;
    location: LocationBlockProps;
    reviews: ReviewsBlockProps;
    event: EventBlockProps;
    divider: DividerBlockProps;
    stats: StatsBlockProps;
    rates: RatesBlockProps;
}
