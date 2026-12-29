"""Entity names in the Home Assistant language, entity ids from one fixed name.

The name comes from translations/<language>.json, entity.<platform>.<translation_key>.name.
Home Assistant only does that itself with has_entity_name, and before 2026 that also put the
device name into the entity id. So VCC looks the name up here, and gives Home Assistant the
fixed name (English, "Tapwater vandaag" for the hot water sensor) to build the id from:
the ids dashboards and docs use are the same in every language (tests/test_entity_names.py).
"""
from .const import DOMAIN


class TranslatedName:
    """Mixin, first in the bases of an entity with a translation_key."""

    _id_name: str

    @property
    def suggested_object_id(self):
        return self._id_name

    @property
    def name(self):
        # platform_data since 2025, platform before that.
        platform = getattr(self, "platform_data", None) or getattr(self, "platform", None)
        if platform is None:
            return self._id_name
        key = f"component.{DOMAIN}.entity.{platform.domain}.{self.translation_key}.name"
        text = platform.platform_translations.get(key)
        if text is None:
            return self._id_name
        placeholders = getattr(self, "_attr_translation_placeholders", None)
        return text.format(**placeholders) if placeholders else text
