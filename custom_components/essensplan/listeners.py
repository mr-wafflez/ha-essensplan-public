"""Change notifications for entities, open cards and the shopping-list sync."""
from homeassistant.core import callback


class Listeners:
    """subscribe() returns the matching unsubscribe; notify() calls every listener."""

    def subscribe(self, listener):
        self.listeners.add(listener)
        return lambda: self.listeners.discard(listener)

    @callback
    def notify(self, *_):
        for listener in tuple(self.listeners):
            listener()
