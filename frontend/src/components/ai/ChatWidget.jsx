import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  Bot,
  X,
  Send,
  Mic,
  MicOff,
  Loader2,
  Sparkles,
  RotateCcw,
} from "lucide-react";

import { aiChat } from "../../api/ai";
import { useCart } from "../../context/CartContext";
import ProductMiniCard from "./ProductMiniCard";

// ======================================================
// Shiv Samarth AI - floating shopping assistant
//  - Marathi / Hindi / English (typed or by voice)
//  - answers come from the backend (real prices / stock)
//  - can add products to cart and show order status
// ======================================================

const STORAGE_KEY = "ss_ai_chat_v1";

const GREETING = {
  id: "greeting",
  role: "assistant",
  local: true,
  text: "नमस्कार! 🙏 Shiv Samarth Shop मध्ये स्वागत आहे.\nमी तुमचा AI Shopping Assistant आहे. आज मी तुम्हाला कशी मदत करू?",
};

const QUICK_REPLIES = [
  "मला 500 रुपयांच्या आत चांगला साबण दाखव",
  "आजचे offers कोणते आहेत?",
  "माझी order कुठे आहे?",
  "Show cheapest rice",
];

const VOICE_LANGS = [
  { code: "mr-IN", label: "मराठी" },
  { code: "hi-IN", label: "हिंदी" },
  { code: "en-IN", label: "English" },
];

const SpeechRecognition =
  typeof window !== "undefined"
    ? window.SpeechRecognition || window.webkitSpeechRecognition
    : null;

// **bold** -> <strong> (no dangerouslySetInnerHTML)
const renderText = (text) =>
  text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : (
      <span key={i}>{part}</span>
    )
  );

const loadMessages = () => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    if (Array.isArray(saved) && saved.length) return saved;
  } catch {
    /* storage not available */
  }
  return [GREETING];
};

const ChatWidget = () => {
  const location = useLocation();
  const { getCart } = useCart();

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(loadMessages);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState("mr-IN");

  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const recognitionRef = useRef(null);

  // save conversation for this browser tab
  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-30)));
    } catch {
      /* ignore */
    }
  }, [messages]);

  // scroll to the newest message
  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, open]);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 150);
  }, [open]);

  // close with Escape
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => () => recognitionRef.current?.abort?.(), []);

  const send = useCallback(
    async (rawText) => {
      const text = (rawText ?? "").trim();
      if (!text || loading) return;

      const userMessage = { id: `u${Date.now()}`, role: "user", text };

      // last 8 real messages are sent as context
      const history = messages
        .filter((m) => !m.local && !m.error)
        .slice(-8)
        .map((m) => ({ role: m.role, text: m.text }));

      setMessages((prev) => [...prev, userMessage]);
      setInput("");
      setLoading(true);

      try {
        const { data } = await aiChat(text, history);

        setMessages((prev) => [
          ...prev,
          {
            id: `a${Date.now()}`,
            role: "assistant",
            text: data.reply,
            products: data.products || [],
            mode: data.mode,
          },
        ]);

        if (data.actions?.includes("cart_updated")) getCart();
      } catch (error) {
        const status = error.response?.status;

        setMessages((prev) => [
          ...prev,
          {
            id: `e${Date.now()}`,
            role: "assistant",
            error: true,
            text:
              status === 429
                ? error.response.data?.message ||
                  "तुम्ही खूप वेगाने messages पाठवत आहात. थोड्या वेळाने पुन्हा प्रयत्न करा."
                : "माफ करा, आत्ता उत्तर देता आले नाही. कृपया पुन्हा प्रयत्न करा.",
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [loading, messages, getCart]
  );

  // voice callback must always call the latest send()
  const sendRef = useRef(send);
  sendRef.current = send;

  // ---------------- voice ----------------

  const toggleVoice = () => {
    if (!SpeechRecognition) return;

    if (listening) {
      recognitionRef.current?.stop();
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = voiceLang;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) sendRef.current(transcript);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);

    recognitionRef.current = recognition;
    setListening(true);

    try {
      recognition.start();
    } catch {
      setListening(false);
    }
  };

  const resetChat = () => {
    setMessages([GREETING]);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  };

  // the admin panel has its own layout
  if (location.pathname.startsWith("/admin")) return null;

  const onlyGreeting = messages.length === 1;

  return (
    <>
      {/* ---------------- floating button ---------------- */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open AI shopping assistant"
          className="fixed bottom-5 right-5 z-[60] flex items-center gap-2 rounded-full bg-green-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-green-600/30 transition hover:scale-105 hover:bg-green-700"
        >
          <Sparkles size={18} />
          <span className="hidden sm:inline">Ask AI</span>
        </button>
      )}

      {/* ---------------- chat panel ---------------- */}
      {open && (
        <div
          role="dialog"
          aria-label="Shiv Samarth AI assistant"
          className="fixed inset-x-3 bottom-3 z-[60] flex h-[78vh] max-h-[640px] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[400px]"
        >
          {/* header */}
          <div className="flex items-center justify-between bg-gradient-to-r from-green-600 to-emerald-600 px-4 py-3 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20">
                <Bot size={20} />
              </div>
              <div>
                <p className="text-sm font-bold leading-tight">Shiv Samarth AI</p>
                <p className="flex items-center gap-1.5 text-[11px] text-green-50">
                  <span className="h-1.5 w-1.5 rounded-full bg-green-300" />
                  Your Smart Shopping Assistant
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={resetChat}
                aria-label="New chat"
                title="New chat"
                className="rounded-lg p-2 hover:bg-white/15"
              >
                <RotateCcw size={16} />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close chat"
                className="rounded-lg p-2 hover:bg-white/15"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* messages */}
          <div className="flex-1 space-y-3 overflow-y-auto bg-gray-50 px-3 py-4">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    m.role === "user"
                      ? "rounded-br-sm bg-green-600 text-white"
                      : m.error
                      ? "rounded-bl-sm border border-red-100 bg-red-50 text-red-700"
                      : "rounded-bl-sm bg-white text-gray-800 shadow-sm"
                  }`}
                >
                  {renderText(m.text)}
                </div>

                {m.products?.length > 0 && (
                  <div className="-mx-1 mt-2 flex w-full gap-2.5 overflow-x-auto px-1 pb-1">
                    {m.products.map((p) => (
                      <ProductMiniCard key={p.id} product={p} compact />
                    ))}
                  </div>
                )}
              </div>
            ))}

            {onlyGreeting && !loading && (
              <div className="flex flex-wrap gap-2 pt-1">
                {QUICK_REPLIES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => send(q)}
                    className="rounded-full border border-green-200 bg-white px-3 py-1.5 text-xs font-medium text-green-700 transition hover:bg-green-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {loading && (
              <div className="flex items-start">
                <div className="flex items-center gap-1 rounded-2xl rounded-bl-sm bg-white px-4 py-3 shadow-sm">
                  {[0, 150, 300].map((delay) => (
                    <span
                      key={delay}
                      className="h-2 w-2 animate-bounce rounded-full bg-green-500"
                      style={{ animationDelay: `${delay}ms` }}
                    />
                  ))}
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="border-t border-gray-100 bg-white p-3"
          >
            {SpeechRecognition && listening && (
              <p className="mb-2 flex items-center gap-2 text-xs font-medium text-red-500">
                <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
                Listening... बोला
              </p>
            )}

            <div className="flex items-center gap-2">
              {SpeechRecognition && (
                <>
                  <select
                    value={voiceLang}
                    onChange={(e) => setVoiceLang(e.target.value)}
                    aria-label="Voice language"
                    className="rounded-lg border border-gray-200 bg-gray-50 px-1.5 py-2 text-xs text-gray-600 outline-none"
                  >
                    {VOICE_LANGS.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={toggleVoice}
                    aria-label={listening ? "Stop listening" : "Speak"}
                    className={`rounded-full p-2.5 transition ${
                      listening
                        ? "bg-red-100 text-red-600"
                        : "bg-gray-100 text-gray-600 hover:bg-green-50 hover:text-green-700"
                    }`}
                  >
                    {listening ? <MicOff size={17} /> : <Mic size={17} />}
                  </button>
                </>
              )}

              <input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                maxLength={500}
                placeholder="काहीही विचारा..."
                className="min-w-0 flex-1 rounded-full border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm outline-none focus:border-green-500 focus:bg-white focus:ring-2 focus:ring-green-100"
              />

              <button
                type="submit"
                disabled={!input.trim() || loading}
                aria-label="Send"
                className="rounded-full bg-green-600 p-2.5 text-white transition hover:bg-green-700 disabled:opacity-50"
              >
                {loading ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
              </button>
            </div>

            <p className="mt-2 text-center text-[10px] text-gray-400">
              AI can make mistakes. Prices and stock are always from our shop.
            </p>
          </form>
        </div>
      )}
    </>
  );
};

export default ChatWidget;
