import { useState } from "react";
import { Sparkles, Loader2 } from "lucide-react";

import { aiGenerateDescription } from "../../api/ai";

// "Write with AI" helper for the admin product forms.
// Calls the backend, which calls Gemini. Admin can edit the text after.

const AIDescriptionButton = ({ name, category, unit, onGenerated, disabled }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleClick = async () => {
    if (!name?.trim()) {
      setError("Enter the product name first.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      const res = await aiGenerateDescription({ name, category, unit });
      if (res.data?.description) onGenerated(res.data.description);
    } catch (err) {
      setError(err.response?.data?.message || "AI could not write a description right now.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled || loading}
        className="flex items-center gap-1.5 rounded-lg border border-green-200 bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-100 disabled:opacity-60"
      >
        {loading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
        Write with AI
      </button>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
};

export default AIDescriptionButton;
