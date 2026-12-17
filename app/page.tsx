import Desk from "@/components/desk";
export default function Home() {
  return (
    <Desk
      browserAI={!process.env.AI_GATEWAY_API_KEY && !process.env.OLLAMA_MODEL}
    />
  );
}
