"""HubSpot's built-in CRM object types.

Type IDs were checked against the properties API. ``scope`` is the read scope
HubSpot names when it refuses the object, ``None`` where it names none.
"""

from __future__ import annotations

from typing import NamedTuple


class HubSpotObject(NamedTuple):
    name: str
    type_id: str
    label: str
    scope: str | None


def _read(name: str) -> str:
    return f"crm.objects.{name}.read"


_CONTACTS = _read("contacts")

STANDARD_HUBSPOT_OBJECTS: tuple[HubSpotObject, ...] = (
    HubSpotObject("contacts", "0-1", "Contacts", _CONTACTS),
    HubSpotObject("companies", "0-2", "Companies", _read("companies")),
    HubSpotObject("deals", "0-3", "Deals", _read("deals")),
    HubSpotObject("tickets", "0-5", "Tickets", _read("tickets")),
    HubSpotObject("leads", "0-136", "Leads", _read("leads")),
    HubSpotObject("products", "0-7", "Products", _read("products")),
    HubSpotObject("line_items", "0-8", "Line Items", _read("line_items")),
    HubSpotObject("quotes", "0-14", "Quotes", _read("quotes")),
    HubSpotObject("orders", "0-123", "Orders", _read("orders")),
    HubSpotObject("carts", "0-142", "Carts", _read("carts")),
    HubSpotObject("invoices", "0-53", "Invoices", _read("invoices")),
    HubSpotObject("subscriptions", "0-69", "Subscriptions", _read("subscriptions")),
    HubSpotObject("commerce_payments", "0-101", "Payments", None),
    HubSpotObject("discounts", "0-84", "Discounts", None),
    HubSpotObject("fees", "0-85", "Fees", None),
    HubSpotObject("taxes", "0-86", "Taxes", None),
    # Activities: free text about people.
    HubSpotObject("calls", "0-48", "Calls", _CONTACTS),
    HubSpotObject("emails", "0-49", "Emails", "sales-email-read"),
    HubSpotObject("meetings", "0-47", "Meetings", _CONTACTS),
    HubSpotObject("notes", "0-46", "Notes", _CONTACTS),
    HubSpotObject("tasks", "0-27", "Tasks", _CONTACTS),
    HubSpotObject("communications", "0-18", "Communications", _CONTACTS),
    HubSpotObject("postal_mail", "0-116", "Postal Mail", _CONTACTS),
    HubSpotObject(
        "feedback_submissions", "0-19", "Feedback Submissions", _read("feedback_submissions")
    ),
    HubSpotObject("goal_targets", "0-74", "Goals", None),
    HubSpotObject("appointments", "0-421", "Appointments", _read("appointments")),
    HubSpotObject("courses", "0-410", "Courses", _read("courses")),
    HubSpotObject("listings", "0-420", "Listings", _read("listings")),
    HubSpotObject("services", "0-162", "Services", _read("services")),
    HubSpotObject("projects", "0-970", "Projects", _read("projects")),
    HubSpotObject("users", "0-115", "Users", _read("users")),
)

CUSTOM_OBJECT_SCOPES = "crm.schemas.custom.read and crm.objects.custom.read"
LIST_SCOPE = "crm.lists.read"

#: Singular names, plural names and type IDs → object name.
REF_OBJECT_ALIASES: dict[str, str] = {
    alias: obj.name for obj in STANDARD_HUBSPOT_OBJECTS for alias in (obj.name, obj.type_id)
} | {
    "contact": "contacts",
    "company": "companies",
    "deal": "deals",
    "ticket": "tickets",
    "lead": "leads",
    "product": "products",
    "line_item": "line_items",
    "quote": "quotes",
    "order": "orders",
}
