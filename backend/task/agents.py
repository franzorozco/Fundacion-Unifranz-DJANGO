import math


class TaskRecommendationAgent:
    """
    Agente de Tareas Recomendadas.
    Evalua qué tan compatible es un voluntario con una tarea específica
    y devuelve una lista de tareas ordenadas por puntaje de compatibilidad.

    Dimensiones evaluadas (total 100 pts):
        - Ubicación / ciudad         → 30 pts
        - Habilidades requeridas     → 50 pts
        - Experiencia del voluntario → 20 pts
    """

    def __init__(self, volunteer, tasks):
        self.volunteer = volunteer
        self.tasks = tasks
        self.profile = getattr(volunteer, 'profile', None)
        self.user_skills = [us.skill for us in volunteer.skills.all()]

    # ---------------------------------------------------------
    # PUBLIC API
    # ---------------------------------------------------------

    def recommend(self):
        """
        Devuelve la lista de tareas con su puntaje de compatibilidad,
        ordenada de mayor a menor. Los 3 mejores reciben un razonamiento
        generado por el LLM.
        """
        results = []
        for task in self.tasks:
            score, breakdown_list = self._score_task(task)
            results.append({
                "task": task,
                "score": score,
                "breakdown": breakdown_list,
                "is_recommended": score >= 70,
            })

        # Ordenar por puntaje
        results.sort(key=lambda r: r["score"], reverse=True)

        # Usar LLM para generar un razonamiento personalizado para los 3 mejores
        top_3 = results[:3]
        for item in top_3:
            llm_text = self._generate_llm_reasoning_for_task(item["task"], item["breakdown"])
            if llm_text:
                item["breakdown"] = [llm_text]

        return results

    def _generate_llm_reasoning_for_task(self, task, breakdown_list):
        volunteer_city = self.profile.ciudad if self.profile else "Sin ciudad"
        skills = ", ".join(s.name for s in self.user_skills) if self.user_skills else "Ninguna"

        system_prompt = (
            "Eres el Agente de Recomendación de Fundación Unifranz. Tu objetivo es explicarle al voluntario "
            "en 1 o 2 oraciones cortas y amigables por qué esta tarea es ideal para él, basándote en los datos dados. "
            "No saludes, ve directo al punto. Usa un tono motivador."
        )

        prompt = (
            f"Perfil del Voluntario: Vive en {volunteer_city}, Habilidades: {skills}.\n"
            f"Datos de la Tarea: Ciudad {task.city}, Título: {task.title}.\n"
            f"Hechos analizados: {'; '.join(breakdown_list)}.\n"
            "Escribe la justificación:"
        )

        try:
            from agents.services.llm_client import LLMClientWrapper
            return LLMClientWrapper().invoke(system_prompt, prompt, temperature=0.3).strip()
        except Exception:
            return None

    # ---------------------------------------------------------
    # SCORING
    # ---------------------------------------------------------

    def _score_task(self, task):
        loc_pts, loc_msg = self._location_score(task)
        skill_pts, skill_msg = self._skills_score(task)
        exp_pts, exp_msg = self._experience_score()

        score = min(int(loc_pts + skill_pts + exp_pts), 100)
        breakdown = [loc_msg, skill_msg, exp_msg]
        return score, breakdown

    def _location_score(self, task):
        if not task.city:
            return 30, "La tarea no requiere ciudad específica."

        volunteer_city = (
            self.profile.ciudad.lower().strip()
            if self.profile and self.profile.ciudad
            else ""
        )
        task_city = task.city.lower().strip()

        if volunteer_city and volunteer_city == task_city:
            return 30, f"✅ Tu ciudad coincide con la tarea ({task.city})."
        elif volunteer_city:
            return 10, f"⚠️ Ciudades diferentes: tu ciudad ({self.profile.ciudad}) vs {task.city}."
        else:
            return 5, "ℹ️ No tienes ciudad registrada en tu perfil."

    def _skills_score(self, task):
        task_skills = list(task.required_skills.all())

        if not task_skills:
            return 50, "✅ Esta tarea no requiere habilidades técnicas específicas."

        if not self.user_skills:
            return 0, "⚠️ No tienes habilidades registradas en tu perfil."

        matched = [s for s in task_skills if s in self.user_skills]
        ratio = len(matched) / len(task_skills)
        pts = int(50 * ratio)

        if ratio == 1.0:
            msg = f"✅ Tienes TODAS las habilidades requeridas ({len(matched)}/{len(task_skills)})."
        elif ratio > 0:
            msg = f"⚠️ Tienes {len(matched)} de {len(task_skills)} habilidades requeridas."
        else:
            msg = f"❌ No posees ninguna de las {len(task_skills)} habilidades requeridas."

        return pts, msg

    def _experience_score(self):
        level = (
            self.profile.experience_level
            if self.profile and self.profile.experience_level
            else 1
        )
        pts = int((level / 5.0) * 20)

        if level >= 4:
            msg = f"✅ Nivel de experiencia alto (nivel {level}/5)."
        elif level == 3:
            msg = f"ℹ️ Nivel de experiencia moderado (nivel {level}/5)."
        else:
            msg = f"ℹ️ Nivel de experiencia inicial (nivel {level}/5)."

        return pts, msg


# =============================================================
# AGENTE DE ASIGNACIÓN DE RECOJO
# =============================================================

class PickupAssignmentAgent:
    """
    Agente de Asignación de Recojo de Donaciones.
    Dada una donación con pickup_lat/pickup_lng, evalúa todos los
    voluntarios disponibles y los rankea por:
        - Proximidad geográfica (Haversine)   → 50 pts
        - Experiencia del voluntario           → 30 pts
        - Número de tareas completadas         → 20 pts
    """

    EARTH_RADIUS_KM = 6371

    def __init__(self, donation, volunteers):
        self.donation = donation
        self.volunteers = volunteers

    def assign(self):
        """
        Devuelve lista de voluntarios rankeados con puntaje.
        Los 3 mejores tienen un razonamiento redactado por el LLM.
        """
        if not self.donation.pickup_lat or not self.donation.pickup_lng:
            return []

        results = []
        for v in self.volunteers:
            score, reasoning_list = self._score_volunteer(v)
            results.append({
                "volunteer": v,
                "score": score,
                "reasoning": reasoning_list,
                "is_recommended": score >= 60,
            })

        results.sort(key=lambda r: r["score"], reverse=True)

        top_3 = results[:3]
        for item in top_3:
            llm_text = self._generate_llm_reasoning_for_pickup(item["volunteer"], item["reasoning"])
            if llm_text:
                item["reasoning"] = [llm_text]

        return results

    def _generate_llm_reasoning_for_pickup(self, volunteer, reasoning_list):
        system_prompt = (
            "Eres el Agente de Asignación Logística de Fundación Unifranz. Explícale al administrador "
            "en 1 oración directa por qué este voluntario es buen candidato para recoger la donación, "
            "basándote en la distancia y experiencia dadas. Ve al grano, sin saludos."
        )

        prompt = (
            f"Voluntario: {volunteer.username}.\n"
            f"Hechos analizados: {'; '.join(reasoning_list)}.\n"
            "Redacta el razonamiento:"
        )

        try:
            from agents.services.llm_client import LLMClientWrapper
            return LLMClientWrapper().invoke(system_prompt, prompt, temperature=0.25).strip()
        except Exception:
            return None

    def _score_volunteer(self, volunteer):
        prox_pts, prox_msg = self._proximity_score(volunteer)
        exp_pts, exp_msg = self._experience_score(volunteer)
        task_pts, task_msg = self._completed_tasks_score(volunteer)

        score = min(int(prox_pts + exp_pts + task_pts), 100)
        reasoning = [prox_msg, exp_msg, task_msg]
        return score, reasoning

    def _proximity_score(self, volunteer):
        profile = getattr(volunteer, 'profile', None)
        vol_lat = getattr(profile, 'lat', None) if profile else None
        vol_lng = getattr(profile, 'lng', None) if profile else None

        if vol_lat is None or vol_lng is None:
            return 15, "ℹ️ El voluntario no tiene ubicación registrada (puntaje parcial)."

        distance_km = self._haversine(
            float(self.donation.pickup_lat),
            float(self.donation.pickup_lng),
            float(vol_lat),
            float(vol_lng),
        )

        if distance_km <= 1:
            pts = 50
            msg = f"✅ Muy cerca del punto de recojo ({distance_km:.1f} km)."
        elif distance_km <= 3:
            pts = 40
            msg = f"✅ Cerca del punto de recojo ({distance_km:.1f} km)."
        elif distance_km <= 7:
            pts = 25
            msg = f"⚠️ Distancia moderada al punto de recojo ({distance_km:.1f} km)."
        elif distance_km <= 15:
            pts = 15
            msg = f"⚠️ Un poco lejos del punto de recojo ({distance_km:.1f} km)."
        else:
            pts = 5
            msg = f"❌ Voluntario muy lejos del punto de recojo ({distance_km:.1f} km)."

        return pts, msg

    def _experience_score(self, volunteer):
        profile = getattr(volunteer, 'profile', None)
        level = getattr(profile, 'experience_level', 1) if profile else 1
        pts = int((level / 5.0) * 30)

        if level >= 4:
            msg = f"✅ Alta experiencia general (nivel {level}/5)."
        elif level >= 2:
            msg = f"ℹ️ Experiencia moderada (nivel {level}/5)."
        else:
            msg = f"ℹ️ Voluntario nuevo (nivel {level}/5)."

        return pts, msg

    def _completed_tasks_score(self, volunteer):
        completed = volunteer.task_applications.filter(status="completed").count()

        if completed >= 10:
            pts = 20
            msg = f"✅ Ha completado {completed} tareas anteriores."
        elif completed >= 5:
            pts = 14
            msg = f"ℹ️ Ha completado {completed} tareas anteriores."
        elif completed >= 1:
            pts = 7
            msg = f"ℹ️ Ha completado {completed} tarea(s) anteriores."
        else:
            pts = 0
            msg = "ℹ️ Aún no tiene tareas completadas."

        return pts, msg

    def _haversine(self, lat1, lng1, lat2, lng2):
        from agents.services.matching_engine import VolunteerMatchingEngine
        return VolunteerMatchingEngine.haversine_km(lat1, lng1, lat2, lng2)


# =============================================================
# AGENTE DE MATCHMAKING (SUGERENCIA DE VOLUNTARIOS)
# =============================================================

class VolunteerMatchmakerAgent:
    """
    Agente genérico para evaluar voluntarios contra una Actividad o Tarea.
    Delega el cálculo de compatibilidad al motor unificado `VolunteerMatchingEngine`.
    """
    def __init__(self, target, volunteers, is_campaign_activity=False):
        from agents.services.matching_engine import VolunteerMatchingEngine
        self.target = target
        self.volunteers = volunteers
        self.is_campaign_activity = is_campaign_activity
        self._engine = VolunteerMatchingEngine(
            target,
            is_campaign_activity=is_campaign_activity,
            evaluate_age=False,
        )

    def suggest(self):
        results = self._engine.rank_candidates(self.volunteers, recommended_threshold=60)

        top_3 = results[:3]
        for item in top_3:
            llm_text = self._generate_llm_reasoning(item["volunteer"], item["reasoning"])
            if llm_text:
                item["reasoning"] = [llm_text]

        return results

    def _score_volunteer(self, volunteer):
        return self._engine.score_candidate(volunteer)

    def _generate_llm_reasoning(self, volunteer, reasoning_list):
        system_prompt = (
            "Eres el Agente Matchmaker de Fundación Unifranz. Explica en 1 o 2 oraciones cortas por qué este voluntario "
            "es un buen candidato para la tarea, basándote en los datos dados. Sé directo y profesional."
        )

        prompt = (
            f"Voluntario: {volunteer.username}. "
            f"Hechos: {'; '.join(reasoning_list)}. "
            "Explicación:"
        )

        try:
            from agents.services.llm_client import LLMClientWrapper
            return LLMClientWrapper().invoke(system_prompt, prompt, temperature=0.25).strip()
        except Exception:
            return None
