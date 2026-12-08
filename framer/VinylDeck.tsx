/**
 * vinyl-deck for Framer: a small photoreal turntable that plays a track. MIT.
 *
 * Framer → Assets → Code → + → paste this file, then drop the component on the page.
 * The deck and its hint sit centred in the frame; Size sets the deck's width.
 * To keep it in a corner while the page scrolls, set the frame's Position to Fixed.
 *
 * It loads the <vinyl-deck> web component from the CDN as an ES module (pinned to a version).
 *
 * @framerSupportedLayoutWidth fixed
 * @framerSupportedLayoutHeight fixed
 * @framerIntrinsicWidth 308
 * @framerIntrinsicHeight 300
 */
import { createElement, useEffect, useRef } from "react"
import type { CSSProperties } from "react"
import { addPropertyControls, ControlType } from "framer"

const CDN = "https://cdn.jsdelivr.net/npm/vinyl-deck@0.1.1/dist/vinyl-deck.js"
const HINT = 0.37 // room the hint takes above the deck, as a share of its width; below 180 px the hint keeps its 180 px scale

// The demo page's Framer tab writes the options you picked here.
const DEFAULTS = {
    source: "spotify",
    spotify: "https://open.spotify.com/track/6LxSe8YmdPxy095Ux6znaQ",
    title: "",
    artist: "",
    hintMotion: "rise",
    hintGap: 20,
    copy: "click to play",
    timeDigits: "instant",
    playIcon: false,
    sound: true,
    clickSound: "classic",
    volume: 15,
    size: 200,
    label: 70,
    shadow: true,
    theme: "light",
}

type Track = { file?: string; title?: string; artist?: string }
type Props = Partial<typeof DEFAULTS> & {
    file?: string
    cover?: string | { src?: string }
    playlist?: Track[]
    style?: CSSProperties
}

const text = (v?: string) => (v && v.trim()) || null

// Props → the element's attributes; null removes one.
function attributes(p: typeof DEFAULTS & Props): Record<string, string | null> {
    const cover = typeof p.cover === "string" ? p.cover : p.cover?.src
    const list = (p.playlist || [])
        .filter((t) => t && t.file)
        .map((t) => ({ src: t.file, title: text(t.title) || undefined, artist: text(t.artist) || undefined }))
    return {
        src: p.source === "mp3" ? p.file || null : null,
        playlist: p.source === "playlist" && list.length ? JSON.stringify(list) : null,
        // A fresh instance has no file yet: it plays the Spotify link's 30 s preview, so a click works out of the box.
        spotify: p.source === "spotify" || (p.source === "mp3" && !p.file) ? text(p.spotify) : null,
        title: text(p.title),
        artist: text(p.artist),
        cover: cover || null,
        "hint-motion": p.hintMotion,
        "hint-gap": p.hintGap === 20 ? null : String(p.hintGap),
        copy: text(p.copy),
        "time-digits": p.timeDigits,
        "play-icon": p.playIcon ? "" : null,
        sound: p.sound ? null : "off",
        "click-sound": p.clickSound,
        volume: p.volume === 15 ? null : String(p.volume),
        size: String(p.size),
        shadow: p.shadow ? null : "off",
        theme: p.theme === "light" ? null : p.theme,
    }
}

export default function VinylDeck(props: Props) {
    const p = { ...DEFAULTS, ...props }
    const ref = useRef<HTMLElement>(null)
    const attrs = attributes(p)
    const key = JSON.stringify(attrs)

    // Load the web component once (in the browser only; Framer's server render skips effects).
    useEffect(() => {
        if (!customElements.get("vinyl-deck"))
            import(/* @vite-ignore */ /* webpackIgnore: true */ CDN).catch((e) =>
                console.warn(`vinyl-deck: couldn't load ${CDN}`, e)
            )
    }, [])

    useEffect(() => {
        const el = ref.current
        if (!el) return
        for (const [k, v] of Object.entries(attrs)) {
            if (v == null) el.removeAttribute(k)
            else if (el.getAttribute(k) !== v) el.setAttribute(k, v)
        }
        el.style.setProperty("--vd-label-brightness", String(p.label / 100))
    }, [key, p.label])

    // The deck and its hint sit centred in the frame, as in the demo (the hint takes HINT × width above the deck, plus any extra gap).
    const deck: CSSProperties = {
        position: "absolute",
        left: "50%",
        top: "50%",
        right: "auto",
        bottom: "auto",
        transform: `translate(-50%, calc(-50% + ${(Math.max(p.size, 180) * (HINT - 40 / 260) + p.hintGap) / 2}px))`,
    }
    return (
        <div
            style={{
                width: "100%",
                height: "100%",
                ...props.style,
                position: "relative",
                isolation: "isolate",
            }}
        >
            {createElement("vinyl-deck", { ref, style: deck })}
        </div>
    )
}

VinylDeck.displayName = "Vinyl Deck"

const not = (source: string) => (p: Props) => p.source !== source

addPropertyControls(VinylDeck, {
    source: {
        type: ControlType.Enum,
        title: "Source",
        options: ["spotify", "playlist", "mp3"],
        optionTitles: ["Spotify", "Playlist", "MP3"],
        defaultValue: DEFAULTS.source,
    },
    file: { type: ControlType.File, title: "File", allowedFileTypes: ["mp3"], hidden: not("mp3"), description: "Until a file is set, the Spotify link plays." },
    playlist: {
        type: ControlType.Array,
        title: "Tracks",
        control: {
            type: ControlType.Object,
            controls: {
                file: { type: ControlType.File, title: "File", allowedFileTypes: ["mp3"] },
                title: { type: ControlType.String, title: "Title", placeholder: "From the track" },
                artist: { type: ControlType.String, title: "Artist", placeholder: "From the track" },
            },
        },
        hidden: not("playlist"),
    },
    spotify: {
        type: ControlType.String,
        title: "Link",
        placeholder: "Spotify track link",
        defaultValue: DEFAULTS.spotify,
        hidden: not("spotify"),
        description: "Plays the same song's 30 s preview.",
    },
    title: { type: ControlType.String, title: "Title", placeholder: "From the track", defaultValue: DEFAULTS.title },
    artist: { type: ControlType.String, title: "Artist", placeholder: "From the track", defaultValue: DEFAULTS.artist },
    cover: { type: ControlType.ResponsiveImage, title: "Cover" },
    volume: {
        type: ControlType.Number,
        title: "Volume",
        min: 0,
        max: 100,
        step: 1,
        unit: "%",
        defaultValue: DEFAULTS.volume,
        description: "The music only; the deck's clicks follow Sound.",
    },
    hintMotion: {
        type: ControlType.Enum,
        title: "Motion",
        options: ["rise", "stagger", "bloom", "spring", "mask"],
        optionTitles: ["Rise", "Stagger", "Bloom", "Spring", "Mask"],
        defaultValue: DEFAULTS.hintMotion,
    },
    hintGap: { type: ControlType.Number, title: "Gap", min: 0, max: 80, step: 1, unit: "px", defaultValue: DEFAULTS.hintGap },
    copy: { type: ControlType.String, title: "Copy", placeholder: "click to play", defaultValue: DEFAULTS.copy },
    timeDigits: {
        type: ControlType.Enum,
        title: "Digits",
        options: ["instant", "roll", "blur", "drop", "flip"],
        optionTitles: ["Instant", "Roll", "Blur", "Drop", "Flip"],
        defaultValue: DEFAULTS.timeDigits,
    },
    playIcon: { type: ControlType.Boolean, title: "Play icon", defaultValue: DEFAULTS.playIcon },
    sound: { type: ControlType.Boolean, title: "Sound", defaultValue: DEFAULTS.sound },
    clickSound: {
        type: ControlType.Enum,
        title: "Click",
        options: ["classic", "tap", "tick", "force", "pop", "key", "off"],
        optionTitles: ["Classic click", "Soft tap", "Crisp tick", "Force click", "Pop", "Key switch", "Off"],
        defaultValue: DEFAULTS.clickSound,
        hidden: (p: Props) => p.sound === false,
    },
    size: { type: ControlType.Number, title: "Size", min: 60, max: 400, step: 10, unit: "px", defaultValue: DEFAULTS.size },
    label: { type: ControlType.Number, title: "Label", min: 30, max: 100, step: 1, unit: "%", defaultValue: DEFAULTS.label },
    shadow: { type: ControlType.Boolean, title: "Shadow", defaultValue: DEFAULTS.shadow },
    theme: {
        type: ControlType.Enum,
        title: "Hint theme",
        options: ["light", "dark", "auto"],
        optionTitles: ["Light", "Dark", "Auto"],
        displaySegmentedControl: true,
        defaultValue: DEFAULTS.theme,
    },
})
