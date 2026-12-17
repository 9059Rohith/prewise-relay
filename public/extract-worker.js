import { sourceTitle } from "./source-title.mjs";
// The model runs in a dedicated worker. Only the saved draft leaves this browser.
self.onmessage = async ({ data: note }) => {
  try {
    const { pipeline, env } =
      await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js");
    env.allowLocalModels = false;
    env.backends.onnx.wasm.numThreads = 1;
    const generate = await pipeline(
      "text2text-generation",
      "Xenova/flan-t5-small",
      {
        device: "wasm",
        dtype: "q8",
        revision: "311454e83bc784267fd7eef5940ee854144abbec",
        progress_callback: (e) => {
          if (e.status === "progress" && e.file?.endsWith(".onnx"))
            self.postMessage({
              status: "Loading model · " + Math.floor(e.progress) + "%",
            });
        },
      },
    );
    self.postMessage({ status: "Reading note…" });
    const [out] = await generate("summarize: " + note, {
      max_new_tokens: 24,
      do_sample: false,
      num_beams: 3,
    });
    const { title, usedExcerpt } = sourceTitle(out.generated_text, note);
    self.postMessage({ draft: { title, description: note }, usedExcerpt });
  } catch {
    self.postMessage({
      error:
        "The language model could not prepare this note. Retry, or enter the title and description manually.",
    });
  }
};
