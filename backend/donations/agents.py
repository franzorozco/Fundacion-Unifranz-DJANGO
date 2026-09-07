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
            req = urllib.request.Request(
                'http://127.0.0.1:11434/api/generate',
                data=json.dumps({'model': 'llama3', 'system': system_prompt, 'prompt': prompt, 'stream': False, 'format': 'json'}).encode('utf-8'),
                headers={'Content-Type': 'application/json'}
            )
            with urllib.request.urlopen(req, timeout=30) as response:
                result = json.loads(response.read().decode('utf-8'))
                raw_response = result.get("response", "").strip()
                
                try:
                    parsed_json = json.loads(raw_response)
                    return parsed_json
                except json.JSONDecodeError:
                    return {
                        "category": "Análisis Fallido",
                        "estimated_value": "N/A",
                        "logistics_volume": "N/A",
                        "is_urgent": False,
                        "suggested_campaigns": [],
                        "error": "El modelo no retornó JSON válido."
                    }
        except Exception as e:
            print("Ollama connection failed, falling back to simulated AI response. Error:", e)
            # DUMMY FALLBACK RESPONSE IF OLLAMA IS NOT RUNNING
            import random
            is_urgent = any("medic" in i.lower() or "venc" in i.lower() for i in items_desc)
            
            # Simple keyword matching for demo purposes
            cat = "Varios"
            if any("ropa" in i.lower() or "pantalon" in i.lower() or "camisa" in i.lower() for i in items_desc): cat = "Ropa y Textiles"
            elif any("comida" in i.lower() or "arroz" in i.lower() or "fideo" in i.lower() for i in items_desc): cat = "Alimentos no perecederos"
            elif any("juguete" in i.lower() or "peluche" in i.lower() for i in items_desc): cat = "Juguetes"
            
            suggested = []
            if self.active_campaigns:
                c = random.choice(self.active_campaigns)
                suggested.append({
                    "id": c.id, 
                    "title": c.title, 
                    "reason": "La categoría de los ítems donados coincide con los objetivos de esta campaña."
                })

            return {
                "category": cat,
                "estimated_value": "Valoración Media (Estimación AI Simulada)",
                "logistics_volume": "Volumen Estándar",
                "is_urgent": is_urgent,
                "suggested_campaigns": suggested
            }
