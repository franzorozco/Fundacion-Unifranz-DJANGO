"""
[LEGACY MODULE]
Módulo heredado de consultas fijas de solo lectura.
Reemplazado por las herramientas parametrizables `@tool` en `agents/services/agent_tools.py`.
Se conserva únicamente por compatibilidad histórica; no lo uses en nuevos agentes.
"""
from django.db.models import Sum, Count, Q
from django.utils import timezone
from donations.models import Donation, DonationItem
from users.models import VolunteerProfile, User, Skill, UserSkill
from campaigns.models import Campaign
from aid_requests.models import HelpRequest, HelpRequestItem, HelpRequestVerificationReport
from task.models import Task, TaskVolunteer

def get_donations_summary() -> str:
    """
    Retorna un resumen formateado de las donaciones en el sistema (montos, estados y donaciones recientes).
    """
    try:
        total_money = Donation.objects.filter(status="received").aggregate(total=Sum('money_amount'))['total'] or 0
        total_pending = Donation.objects.filter(status="pending").aggregate(total=Sum('money_amount'))['total'] or 0
        
        status_counts = Donation.objects.values('status').annotate(count=Count('id'))
        status_str = ", ".join([f"{item['status']}: {item['count']}" for item in status_counts])
        
        recent_donations = Donation.objects.select_related('donor').order_by('-created_at')[:5]
        recent_list = []
        for d in recent_donations:
            items_str = ", ".join([f"{item.name} (x{item.quantity})" for item in d.items.all()])
            item_desc = f" ({items_str})" if items_str else ""
            amount_desc = f" - ${d.money_amount}" if d.money_amount else ""
            recent_list.append(f"- Donación #{d.id} de {d.donor.email}{amount_desc}{item_desc} [{d.get_status_display()}]")
            
        recent_str = "\n".join(recent_list) if recent_list else "- No hay donaciones registradas recientemente."
        
        return f"""
====== RESUMEN DE DONACIONES ======
- Total Recaudado (Recibido): ${total_money:.2f}
- Total Pendiente: ${total_pending:.2f}
- Cantidad de Donaciones por Estado: {status_str}

Últimas Donaciones:
{recent_str}
==================================
"""
    except Exception as e:
        return f"Error al obtener resumen de donaciones: {str(e)}"


def get_volunteers_summary() -> str:
    """
    Retorna estadísticas sobre el cuerpo de voluntarios, horas acumuladas y habilidades disponibles.
    Filtra los perfiles para considerar solo a usuarios con el rol de 'Voluntario'.
    """
    try:
        volunteers_qs = VolunteerProfile.objects.filter(user__role__name="Voluntario")
        
        total_volunteers = volunteers_qs.count()
        available_volunteers = volunteers_qs.filter(is_available=True).count()
        total_hours = volunteers_qs.aggregate(total=Sum('total_hours'))['total'] or 0
        
        # Nueva métrica: Usuarios globales en el sistema por rol
        total_users = User.objects.count()
        role_counts = User.objects.values('role__name').annotate(count=Count('id'))
        role_str = ", ".join([f"{item['role__name'] or 'Sin Rol'}: {item['count']}" for item in role_counts])
        
        top_volunteers = volunteers_qs.select_related('user').order_by('-total_hours')[:5]
        top_list = [f"- {v.user.email}: {v.total_hours} horas (Nivel {v.experience_level}) en {v.ciudad}" for v in top_volunteers]
        top_str = "\n".join(top_list) if top_list else "- No hay voluntarios registrados con el rol 'Voluntario'."
        
        skills = Skill.objects.annotate(count=Count('userskill')).order_by('-count')[:5]
        skills_str = ", ".join([f"{s.name} ({s.count})" for s in skills])

        return f"""
====== RESUMEN DE VOLUNTARIOS Y USUARIOS ======
- Total de Usuarios Registrados en el Sistema (Global): {total_users} ({role_str})
- Total de Voluntarios con Rol Oficial: {total_volunteers}
- Voluntarios Disponibles Actualmente: {available_volunteers}
- Horas de Servicio Totales Acumuladas: {total_hours} hrs

Top 5 Voluntarios Activos:
{top_str}

Habilidades más Comunes: {skills_str}
==============================================
"""
    except Exception as e:
        return f"Error al obtener resumen de voluntarios: {str(e)}"


def find_matching_volunteers_for_task(task_id: int) -> str:
    """
    Recomienda voluntarios para una tarea basándose en sus habilidades requeridas,
    experiencia, disponibilidad y el rol 'Voluntario'.
    """
    try:
        task = Task.objects.get(id=task_id)
        required_skills = task.required_skills.all()
        
        if not required_skills:
            # Si la tarea no tiene habilidades requeridas, buscar voluntarios disponibles con el rol
            candidates = VolunteerProfile.objects.filter(is_available=True, user__role__name="Voluntario")
            if task.city:
                candidates = candidates.filter(ciudad__iexact=task.city)
            candidates = candidates.select_related('user')[:5]
        else:
            # Buscar voluntarios que tengan al menos una de las habilidades requeridas y el rol
            skill_ids = [s.id for s in required_skills]
            user_ids_with_skills = UserSkill.objects.filter(skill_id__in=skill_ids).values_list('user_id', flat=True)
            
            candidates = VolunteerProfile.objects.filter(
                user_id__in=user_ids_with_skills,
                is_available=True,
                user__role__name="Voluntario"
            )
            if task.city:
                candidates = candidates.filter(ciudad__iexact=task.city)
            candidates = candidates.select_related('user')[:5]

        cand_list = []
        for c in candidates:
            skills_str = ", ".join([us.skill.name for us in c.user.skills.all()[:3]])
            cand_list.append(
                f"- {c.user.email} (Ciudad: {c.ciudad}, Exp: Lvl {c.experience_level}, "
                f"Horas totales: {c.total_hours}h, Skills: {skills_str})"
            )
            
        cand_str = "\n".join(cand_list) if cand_list else "- No se encontraron voluntarios disponibles que califiquen automáticamente."
        skills_req_str = ", ".join([s.name for s in required_skills])

        return f"""
====== RECOMENDACIÓN PARA TAREA: {task.title} ======
- Descripción Tarea: {task.description}
- Ciudad Requerida: {task.city or "Cualquiera"}
- Habilidades Requeridas: {skills_req_str or "Ninguna específica"}
- Voluntarios sugeridos:
{cand_str}
===================================================
"""
    except Task.DoesNotExist:
        return f"Error: La tarea con ID {task_id} no existe."
    except Exception as e:
        return f"Error al buscar coincidencias de voluntariado: {str(e)}"


def get_campaigns_summary() -> str:
    """
    Retorna el estado de las campañas activas, sus metas financieras y progreso.
    """
    try:
        active_campaigns = Campaign.objects.filter(
            Q(status="active") | Q(status="published")
        )
        
        camp_list = []
        for c in active_campaigns:
            # Usar los campos del modelo real
            raised = c.collected_amount or 0
            target_amount = c.goal_amount or 0
            
            percentage = (raised / target_amount * 100) if target_amount > 0 else 0
            
            camp_list.append(
                f"- Campaña: '{c.title}'\n"
                f"  Meta: ${target_amount:.2f} | Recaudado: ${raised:.2f} ({percentage:.1f}%)\n"
                f"  Estado: {c.get_status_display()} | Cierre: {c.end_date if c.end_date else 'N/A'}"
            )
            
        camp_str = "\n\n".join(camp_list) if camp_list else "- No hay campañas activas registradas."
        
        return f"""
====== RESUMEN DE CAMPAÑAS ACTIVAS ======
{camp_str}
=========================================
"""
    except Exception as e:
        return f"Error al obtener resumen de campañas: {str(e)}"


def get_help_requests_summary() -> str:
    """
    Retorna el estado de las solicitudes de ayuda humanitaria registradas.
    """
    try:
        total_requests = HelpRequest.objects.count()
        pending_requests = HelpRequest.objects.filter(status="pending")
        pending_count = pending_requests.count()
        
        pending_list = []
        for hr in pending_requests[:5]:
            items_str = ", ".join([f"{item.item_name} (x{item.quantity})" for item in hr.items.all()])
            items_desc = f" | Necesidades: {items_str}" if items_str else ""
            pending_list.append(
                f"- Solicitud #{hr.id} - '{hr.title}' de {hr.contact_name} ({hr.ciudad}){items_desc} [{hr.get_request_type_display()}]"
            )
            
        pending_str = "\n".join(pending_list) if pending_list else "- No hay solicitudes pendientes."
        
        return f"""
====== RESUMEN DE SOLICITUDES DE AYUDA ======
- Total de Solicitudes Recibidas: {total_requests}
- Solicitudes Pendientes de Atención: {pending_count}

Detalles de Solicitudes Pendientes (Top 5):
{pending_str}
============================================
"""
    except Exception as e:
        return f"Error al obtener resumen de solicitudes de ayuda: {str(e)}"


def match_resources_for_help_request(help_request_id: int) -> str:
    """
    Busca donaciones en especie o fondos que coincidan semántica o textualmente con una solicitud de ayuda.
    """
    try:
        hr = HelpRequest.objects.get(id=help_request_id)
        hr_items = hr.items.all()
        
        # Buscar donaciones en especie que no hayan sido distribuidas y que compartan palabras clave
        available_donations = Donation.objects.filter(status="received")
        
        matches = []
        for donation in available_donations:
            for d_item in donation.items.all():
                for hr_item in hr_items:
                    # Comparación simple de coincidencia de texto
                    if (hr_item.item_name.lower() in d_item.name.lower()) or (d_item.name.lower() in hr_item.item_name.lower()):
                        matches.append(
                            f"- Donación #{donation.id} contiene: '{d_item.name}' (Estado: {d_item.get_condition_display()}, Cantidad: {d_item.quantity}) "
                            f"-> Coincide con tu necesidad: '{hr_item.item_name}'"
                        )
                        break
                        
        matches_str = "\n".join(set(matches)) if matches else "- No se encontraron donaciones físicas exactas en almacén que coincidan."
        
        items_req_str = ", ".join([f"{item.item_name} (x{item.quantity})" for item in hr_items])
        
        return f"""
====== COINCIDENCIA DE RECURSOS PARA SOLICITUD: {hr.title} ======
- Beneficiario: {hr.contact_name} en {hr.ciudad}
- Descripción Necesidad: {hr.description}
- Artículos Requeridos: {items_req_str}

Donaciones Disponibles Coincidentes:
{matches_str}
================================================================
"""
    except HelpRequest.DoesNotExist:
        return f"Error: La solicitud de ayuda con ID {help_request_id} no existe."
    except Exception as e:
        return f"Error al emparejar recursos para la solicitud de ayuda: {str(e)}"
