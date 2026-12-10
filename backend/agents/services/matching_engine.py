"""
Motor Unificado de Matching de Voluntarios (Consolidación de Código - Punto 5).
Centraliza la lógica compartida que antes estaba duplicada en `campaigns/agent.py`,
`task/agent.py` y `task/agents.py`, manteniendo compatibilidad total con sus interfaces.
"""
import math
from datetime import date


class VolunteerMatchingEngine:
    """
    Motor determinista multi-criterio para evaluar compatibilidad entre un Voluntario
    y una Tarea o Actividad de Campaña.
    - Con `evaluate_age=True`: Ubicación (25), Habilidades (40), Experiencia (20), Edad (15).
    - Con `evaluate_age=False`: Ubicación (30), Habilidades (50), Experiencia (20).
    """
    EARTH_RADIUS_KM = 6371.0

    def __init__(self, target, is_campaign_activity: bool = False, evaluate_age: bool = False):
        self.target = target
        self.is_campaign_activity = is_campaign_activity
        self.evaluate_age = evaluate_age

    @staticmethod
    def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
        phi1 = math.radians(lat1)
        phi2 = math.radians(lat2)
        d_phi = math.radians(lat2 - lat1)
        d_lam = math.radians(lng2 - lng1)
        a = (
            math.sin(d_phi / 2) ** 2
            + math.cos(phi1) * math.cos(phi2) * math.sin(d_lam / 2) ** 2
        )
        c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
        return VolunteerMatchingEngine.EARTH_RADIUS_KM * c

    def _get_target_city(self):
        if self.is_campaign_activity:
            try:
                if hasattr(self.target, "location") and self.target.location and self.target.location.city:
                    return self.target.location.city
            except Exception:
                pass
            campaign = getattr(self.target, "campaign", None)
            return getattr(campaign, "city", None) if campaign else None
        return getattr(self.target, "city", None)

    def _get_target_skills(self):
        if self.is_campaign_activity:
            return [req.skill for req in self.target.skill_requirements.select_related("skill").all()]
        return list(self.target.required_skills.all())

    def _score_location(self, volunteer) -> tuple:
        max_pts = 25 if self.evaluate_age else 30
        target_city = self._get_target_city()
        if not target_city:
            return max_pts, "La actividad no requiere una ciudad específica."

        profile = getattr(volunteer, "profile", None)
        vol_city = profile.ciudad if profile and profile.ciudad else ""

        if vol_city and vol_city.lower().strip() == target_city.lower().strip():
            return max_pts, f"✅ Reside en la misma ciudad ({target_city})."
        if vol_city:
            partial = 5 if self.evaluate_age else 10
            return partial, f"⚠️ Reside en otra ciudad ({vol_city} vs {target_city})."
        return (0 if self.evaluate_age else 5), "ℹ️ No tiene ciudad registrada."

    def _score_skills(self, volunteer) -> tuple:
        max_pts = 40 if self.evaluate_age else 50
        target_skills = self._get_target_skills()
        if not target_skills:
            return max_pts, "✅ No requiere habilidades técnicas específicas."

        vol_skills = [us.skill for us in volunteer.skills.select_related("skill").all()]
        if not vol_skills:
            return 0, "⚠️ El voluntario no tiene habilidades registradas."

        matched = [s for s in target_skills if s in vol_skills]
        ratio = len(matched) / len(target_skills)
        pts = int(max_pts * ratio)

        if ratio == 1.0:
            msg = f"✅ Cumple todas las habilidades requeridas ({len(matched)}/{len(target_skills)})."
        elif ratio > 0:
            msg = f"⚠️ Cumple {len(matched)} de {len(target_skills)} habilidades requeridas."
        else:
            msg = "❌ No cumple las habilidades solicitadas."
        return pts, msg

    def _score_experience(self, volunteer) -> tuple:
        profile = getattr(volunteer, "profile", None)
        level = profile.experience_level if profile and profile.experience_level else None
        if not level:
            return (5 if self.evaluate_age else 4), "ℹ️ No se pudo evaluar su nivel de experiencia."

        pts = int((level / 5.0) * 20)
        if level >= 4:
            msg = f"✅ Nivel de experiencia alto (nivel {level}/5)."
        elif level == 3:
            msg = f"ℹ️ Nivel de experiencia moderado (nivel {level}/5)."
        else:
            msg = f"ℹ️ Voluntario inicial (nivel {level}/5)."
        return pts, msg

    def _score_age(self, volunteer) -> tuple:
        min_age = getattr(self.target, "min_age", None)
        max_age = getattr(self.target, "max_age", None)

        if not min_age and not max_age:
            return 15, "La actividad no tiene restricciones de edad."

        birth = getattr(volunteer, "fecha_nacimiento", None)
        if not birth:
            return 0, "No registró fecha de nacimiento para verificar edad."

        today = date.today()
        age = today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))
        is_valid = True
        if min_age and age < min_age:
            is_valid = False
        if max_age and age > max_age:
            is_valid = False

        if is_valid:
            return 15, f"✅ Su edad ({age} años) está dentro del rango solicitado."
        return 0, f"❌ Su edad ({age} años) no cumple el rango ({min_age or 'N/A'} - {max_age or 'N/A'})."

    def score_candidate(self, volunteer) -> tuple:
        """Retorna `(score_0_100, breakdown_list)`."""
        loc_pts, loc_msg = self._score_location(volunteer)
        skill_pts, skill_msg = self._score_skills(volunteer)
        exp_pts, exp_msg = self._score_experience(volunteer)

        total = loc_pts + skill_pts + exp_pts
        reasons = [loc_msg, skill_msg, exp_msg]

        if self.evaluate_age:
            age_pts, age_msg = self._score_age(volunteer)
            total += age_pts
            reasons.append(age_msg)

        return min(int(total), 100), reasons

    def evaluate_single(self, volunteer, recommended_threshold: int = 60, heading_style: str = "task") -> dict:
        score, breakdown = self.score_candidate(volunteer)
        if heading_style == "campaign":
            if score >= 85:
                conclusion = f"🤖 Agente Inteligente (Match {score}%): Postulante EXCEPCIONAL. "
            elif score >= 60:
                conclusion = f"🤖 Agente Inteligente (Match {score}%): Postulante MUY ADECUADO. "
            elif score >= 40:
                conclusion = f"🤖 Agente Inteligente (Match {score}%): Postulante PARCIALMENTE COMPATIBLE. "
            else:
                conclusion = f"🤖 Agente Inteligente (Match {score}%): Postulante POCO COMPATIBLE. "
        else:
            if score >= 80:
                conclusion = f"🤖 Agente Inteligente (Match {score}%): Postulante ALTAMENTE RECOMENDADO. "
            elif score >= 50:
                conclusion = f"🤖 Agente Inteligente (Match {score}%): Postulante ADECUADO. "
            else:
                conclusion = f"🤖 Agente Inteligente (Match {score}%): Postulante POCO COMPATIBLE. "

        return {
            "score": score,
            "reasoning": conclusion + " ".join(breakdown),
            "is_recommended": score >= recommended_threshold,
            "breakdown": breakdown,
        }

    def rank_candidates(self, volunteers, recommended_threshold: int = 60) -> list:
        results = []
        for v in volunteers:
            score, breakdown = self.score_candidate(v)
            results.append({
                "volunteer": v,
                "score": score,
                "reasoning": breakdown,
                "is_recommended": score >= recommended_threshold,
            })
        results.sort(key=lambda r: r["score"], reverse=True)
        return results
