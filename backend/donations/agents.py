import json
import urllib.request

class DonationAnalysisAgent:
    """
    Agente que analiza una donación entrante (con sus ítems o descripción general)
    y la contrasta con las campañas activas para generar métricas en formato JSON.
    """
    def __init__(self, donation, active_campaigns):
        self.donation = donation
        self.active_campaigns = active_campaigns

    def analyze(self):
        items = list(self.donation.items.all())
        items_desc = []
        if items:
            for item in items:
                items_desc.append(f"- {item.quantity}x {item.name} (Condición: {item.condition})")
        else:
            items_desc.append("No hay ítems registrados, solo una donación general.")
        
        items_text = "\n".join(items_desc)
        
        campaigns_desc = []
        for c in self.active_campaigns:
            campaigns_desc.append(f"- ID {c.id}: {c.title}. Categoría: {c.category}. Tags: {c.tags}")
        campaigns_text = "\n".join(campaigns_desc) if campaigns_desc else "No hay campañas activas en este momento."

        system_prompt = (
            "Eres el Agente de Logística y Triaje de la Fundación. Tu tarea es analizar "
            "la donación recibida y generar una respuesta EXACTAMENTE en formato JSON. "
            "No incluyas explicaciones ni texto fuera del JSON."
        )

        prompt = (
            f"DATOS DE LA DONACIÓN:\n"
            f"Notas del donante: {self.donation.notes or 'Sin notas'}\n"
            f"Monto de dinero: ${self.donation.money_amount or 0}\n"
            f"Ítems donados:\n{items_text}\n\n"
            f"CAMPAÑAS ACTIVAS:\n{campaigns_text}\n\n"
            "Retorna un JSON estricto con la siguiente estructura y claves exactas:\n"
            "{\n"
            '  "category": "Una sola frase resumiendo la categoría (ej. Ropa, Alimentos, Salud)",\n'
            '  "estimated_value": "Valoración cualitativa (ej. Valor Alto, Impacto Medio)",\n'
            '  "logistics_volume": "Estimación logística (ej. Paquete Pequeño, Mediano, Requiere Transporte Pesado)",\n'
            '  "is_urgent": true o false (booleano),\n'
            '  "suggested_campaigns": [{"id": 1, "title": "Nombre", "reason": "Justificación breve"}]\n'
            "}"
        )

        try:
            from agents.services.llm_client import LLMClientWrapper
            llm = LLMClientWrapper()
            raw_response = llm.invoke(
                system_prompt,
                prompt,
                temperature=0.15,
                json_mode=True,
            ).strip()
            if raw_response.startswith("```"):
                raw_response = raw_response.replace("```json", "").replace("```", "").strip()
            return json.loads(raw_response)
        except Exception as e:
            print("DonationAnalysisAgent LLM failed, falling back to deterministic triage. Error:", e)
            is_urgent = any("medic" in i.lower() or "venc" in i.lower() for i in items_desc)

            cat = "Varios"
            keywords = []
            if any("ropa" in i.lower() or "pantalon" in i.lower() or "camisa" in i.lower() or "abrigo" in i.lower() for i in items_desc):
                cat = "Ropa y Textiles"
                keywords = ["ropa", "abrigo", "invierno", "social"]
            elif any("comida" in i.lower() or "arroz" in i.lower() or "fideo" in i.lower() or "alimento" in i.lower() for i in items_desc):
                cat = "Alimentos no perecederos"
                keywords = ["alimento", "comida", "víveres", "nutrición"]
            elif any("juguete" in i.lower() or "peluche" in i.lower() or "útil" in i.lower() for i in items_desc):
                cat = "Juguetes y Educación"
                keywords = ["educación", "niñ", "juguete", "escolar"]
            elif any("medic" in i.lower() or "salud" in i.lower() for i in items_desc):
                cat = "Salud y Medicamentos"
                keywords = ["salud", "medic"]

            suggested = []
            if self.active_campaigns:
                # Emparejamiento determinista por categoría/tags (sin random.choice)
                best_camp = None
                for c in self.active_campaigns:
                    haystack = f"{c.title} {c.category or ''} {c.tags or ''}".lower()
                    if any(kw in haystack for kw in keywords):
                        best_camp = c
                        break
                if best_camp is None:
                    best_camp = min(
                        self.active_campaigns,
                        key=lambda c: float(c.progress_percentage()) if hasattr(c, "progress_percentage") else 0.0
                    )
                suggested.append({
                    "id": best_camp.id,
                    "title": best_camp.title,
                    "reason": f"Coincide con la categoría '{cat}' o es la campaña activa que más apoyo necesita."
                })

            return {
                "category": cat,
                "estimated_value": "Valoración Media (Triaje Heurístico)",
                "logistics_volume": "Volumen Estándar",
                "is_urgent": is_urgent,
                "suggested_campaigns": suggested
            }
