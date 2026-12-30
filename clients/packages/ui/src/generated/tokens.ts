// Generated from seametry.tokens.json. Do not edit.
export const theme = {
  "dark": {
    "surface": {
      "ground": "#090909",
      "sheet": "#151515",
      "raised": "#1E1E1E",
      "tray": "#040404",
      "inverse": "#E8E8E8"
    },
    "text": {
      "primary": "#E8E8E8",
      "secondary": "#A0A0A0",
      "tertiary": "#878787",
      "faint": "#555555",
      "onTouch": "#141803",
      "inverse": "#090909"
    },
    "line": {
      "rule": "#262626",
      "strong": "#333333",
      "highlight": "rgba(255,255,255,0.06)"
    },
    "accent": {
      "touch": "#98AD39",
      "touchPressed": "#8DA32C",
      "provenance": "#B3A2FF",
      "provenanceField": "#7557FF",
      "touchText": "#AFC45F"
    },
    "status": {
      "success": "#8FCBA4",
      "warning": "#E3C178",
      "error": "#DEA098"
    },
    "figure": {
      "frozen": "#B84C40"
    },
    "engraving": {
      "paper": "#F9FAF4",
      "ink": "#13170E",
      "acid": "#B4D923",
      "acidPressed": "#A5C91A",
      "inkPressed": "#2B3220",
      "lilac": "#C4B7F7",
      "bone": "#ECEEE4",
      "stone": "#0C0E0A",
      "iron": "#D9543B",
      "quiet": {
        "paper": "#4C5546",
        "stone": "#A3A99A",
        "lilac": "#35305A",
        "acid": "#33400A",
        "ink": "#A9AF9F"
      },
      "tray": {
        "paper": "#D5D9CB",
        "stone": "#282D20",
        "lilac": "#A999E9",
        "acid": "#99BA18",
        "ink": "#2B3222"
      },
      "rule": {
        "paper": "#CDD2C3",
        "stone": "#31362C"
      }
    },
    "feature": {
      "ground": "#171C03",
      "sheet": "#1F2507",
      "raised": "#2A310F",
      "text": {
        "primary": "#E8E8E8",
        "secondary": "#A0A0A0"
      }
    }
  },
  "light": {
    "surface": {
      "ground": "#E7E9DF",
      "sheet": "#F2F3EA",
      "raised": "#FAFBF5",
      "tray": "#D4DACB",
      "inverse": "#20251E"
    },
    "text": {
      "primary": "#242B22",
      "secondary": "#3D493C",
      "tertiary": "#51604F",
      "faint": "#9AA596",
      "onTouch": "#141803",
      "inverse": "#F5F5F3"
    },
    "line": {
      "rule": "#CBD1C3",
      "strong": "#A9B3A3",
      "highlight": "rgba(255,255,255,0.55)"
    },
    "accent": {
      "touch": "#98AD39",
      "touchPressed": "#8DA32C",
      "provenance": "#554C9C",
      "provenanceField": "#3520C0",
      "touchText": "#43540B"
    },
    "status": {
      "success": "#2E6947",
      "warning": "#7B5915",
      "error": "#A3433A"
    },
    "figure": {
      "frozen": "#A3433A"
    },
    "engraving": {
      "paper": "#F9FAF4",
      "ink": "#13170E",
      "acid": "#B4D923",
      "acidPressed": "#A5C91A",
      "inkPressed": "#2B3220",
      "lilac": "#C4B7F7",
      "bone": "#ECEEE4",
      "stone": "#0C0E0A",
      "iron": "#D9543B",
      "quiet": {
        "paper": "#4C5546",
        "stone": "#A3A99A",
        "lilac": "#35305A",
        "acid": "#33400A",
        "ink": "#A9AF9F"
      },
      "tray": {
        "paper": "#D5D9CB",
        "stone": "#282D20",
        "lilac": "#A999E9",
        "acid": "#99BA18",
        "ink": "#2B3222"
      },
      "rule": {
        "paper": "#CDD2C3",
        "stone": "#31362C"
      }
    },
    "feature": {
      "ground": "#B8C56A",
      "sheet": "#C5D17C",
      "raised": "#D3DC94",
      "text": {
        "primary": "#20231B",
        "secondary": "#3E432D"
      }
    }
  }
} as const;
export const tokens = {
  "font": {
    "family": {
      "display": [
        "Sentient",
        "Fraunces",
        "Georgia",
        "serif"
      ],
      "ui": [
        "Switzer",
        "Schibsted Grotesk",
        "system-ui",
        "sans-serif"
      ],
      "digest": [
        "Fragment Mono",
        "ui-monospace",
        "monospace"
      ]
    },
    "weight": {
      "light": 300,
      "regular": 400,
      "medium": 500,
      "semibold": 600,
      "bold": 700
    },
    "size": {
      "micro": 12,
      "small": 13,
      "body": 15,
      "lead": 17,
      "title-s": 20,
      "title": 24,
      "title-l": 30,
      "figure": 38,
      "figure-l": 48,
      "display": 60,
      "display-l": 76
    },
    "tracking": {
      "display": "-0.03em",
      "title": "-0.015em",
      "body": "0em",
      "serial": "0.14em"
    }
  },
  "space": {
    "0": 0,
    "1": 2,
    "2": 4,
    "3": 8,
    "4": 12,
    "5": 16,
    "6": 20,
    "7": 24,
    "8": 32,
    "9": 40,
    "10": 56,
    "11": 72,
    "12": 96,
    "13": 128
  },
  "radius": {
    "data": 0,
    "surface": 4,
    "punch": 12,
    "control": 999,
    "sheet": 28
  },
  "size": {
    "tray": 8,
    "target": 44,
    "key": 50,
    "readable": "72ch",
    "content": 1200,
    "public": 1320
  },
  "motion": {
    "duration": {
      "quick": 120,
      "base": 180,
      "settle": 220,
      "sheet": 420,
      "punch": 90,
      "punchStagger": 70,
      "seal": 180,
      "overlay": 320,
      "linger": 6000
    },
    "easing": {
      "standard": [
        0.2,
        0,
        0,
        1
      ],
      "exit": [
        0.4,
        0,
        1,
        1
      ],
      "glide": [
        0.32,
        0.72,
        0,
        1
      ]
    }
  },
  "breakpoint": {
    "s": 480,
    "m": 768,
    "l": 1024,
    "xl": 1280
  },
  "scale": {
    "touch": {
      "50": "#262E02",
      "100": "#394407",
      "200": "#4D5A10",
      "300": "#617219",
      "400": "#778A22",
      "500": "#8DA32C",
      "600": "#A6BB58",
      "700": "#BFD37E",
      "800": "#D9EBA2",
      "900": "#EEFEC0"
    },
    "provenance": {
      "50": "#292753",
      "100": "#3C3972",
      "200": "#4F4C93",
      "300": "#6460B6",
      "400": "#7975DA",
      "500": "#8F8AFF",
      "600": "#A9AAFE",
      "700": "#C5C7FE",
      "800": "#E2E4FF",
      "900": "#F3F4FF"
    },
    "olive": {
      "50": "#1A201A",
      "100": "#2D332C",
      "200": "#414740",
      "300": "#575C56",
      "400": "#6D736C",
      "500": "#848A83",
      "600": "#9CA19B",
      "700": "#B5B9B4",
      "800": "#CED2CD",
      "900": "#E8ECE7"
    }
  },
  "brand": {
    "green": "#98AD39",
    "deepGreen": "#525E1E",
    "violet": "#9370AC",
    "ink": "#000000",
    "white": "#FFFFFF"
  }
} as const;
export type ThemeName = keyof typeof theme;
