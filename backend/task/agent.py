class VolunteerRecommendationAgent:
    """
    Agente Inteligente Heurístico para recomendar voluntarios a tareas.
    Evalúa compatibilidad basado en habilidades, ubicación y experiencia,
    y genera un razonamiento en lenguaje natural.
    """

    def __init__(self, task, volunteer):
        self.task = task
        self.volunteer = volunteer
        self.score = 0
        self.reasoning = []
        self.profile = None

        # Try to get profile if it exists
        if hasattr(self.volunteer, 'profile'):
            self.profile = self.volunteer.profile

    def evaluate(self):
        self._evaluate_location()
        self._evaluate_skills()
        self._evaluate_experience()
        
        # Ensure score is capped
        self.score = min(int(self.score), 100)
        
        # Generate final reasoning text
        if self.score >= 80:
            conclusion = f"🤖 Agente Inteligente (Match {self.score}%): Postulante ALTAMENTE RECOMENDADO. "
        elif self.score >= 50:
            conclusion = f"🤖 Agente Inteligente (Match {self.score}%): Postulante ADECUADO. "
        else:
            conclusion = f"🤖 Agente Inteligente (Match {self.score}%): Postulante POCO COMPATIBLE. "

        full_reasoning = conclusion + " ".join(self.reasoning)
        
        return {
            "score": self.score,
            "reasoning": full_reasoning,
            "is_recommended": self.score >= 80
        }

    def _evaluate_location(self):
        # 30 points max for location match
        if not self.task.city:
            self.score += 30
            self.reasoning.append("La tarea no requiere una ciudad específica (remota o general).")
            return

        if self.profile and self.profile.ciudad:
            if self.task.city.lower().strip() == self.profile.ciudad.lower().strip():
                self.score += 30
                self.reasoning.append(f"Vive en la ciudad requerida ({self.task.city}).")
            else:
                self.score += 10 # Some points for having a profile
                self.reasoning.append(f"Vive en una ciudad diferente ({self.profile.ciudad} vs {self.task.city}).")
        else:
            self.reasoning.append("No ha especificado su ciudad de residencia.")

    def _evaluate_skills(self):
        # 50 points max for skills match
        task_skills = list(self.task.required_skills.all())
        
        if not task_skills:
            self.score += 50
            self.reasoning.append("La tarea no requiere habilidades técnicas específicas.")
            return

        user_skills = [us.skill for us in self.volunteer.skills.all()]
        
        if not user_skills:
            self.reasoning.append("El postulante no ha registrado ninguna habilidad en su perfil.")
            return

        matched_skills = [s for s in task_skills if s in user_skills]
        match_percentage = len(matched_skills) / len(task_skills)
        
        points = int(50 * match_percentage)
        self.score += points

        if match_percentage == 1.0:
            self.reasoning.append("Posee TODAS las habilidades requeridas.")
        elif match_percentage > 0:
            self.reasoning.append(f"Posee {len(matched_skills)} de las {len(task_skills)} habilidades requeridas.")
        else:
            self.reasoning.append("No posee las habilidades solicitadas.")

    def _evaluate_experience(self):
        # 20 points max for experience (level 1-5)
        # 5 = 20, 4 = 16, 3 = 12, 2 = 8, 1 = 4
        if self.profile and self.profile.experience_level:
            exp_points = int((self.profile.experience_level / 5.0) * 20)
            self.score += exp_points
            
            if self.profile.experience_level >= 4:
                self.reasoning.append("Tiene un alto nivel de experiencia.")
            elif self.profile.experience_level == 3:
                self.reasoning.append("Tiene experiencia moderada.")
            else:
                self.reasoning.append("Es un voluntario principiante.")
        else:
            self.score += 4 # Default minimum
            self.reasoning.append("No se pudo evaluar su nivel de experiencia.")
