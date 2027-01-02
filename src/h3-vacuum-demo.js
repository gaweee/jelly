// An isolated simulation for layout previews. No connection to a HA instance.
export function attachVacuumDemo(el, cfg) {
  if (el.localName !== "jelly-vacuum-card" || cfg.demo_data !== true ||
      !/^vacuum\.demo_\w+$/.test(cfg.entity) || !/^sensor\.demo_\w+$/.test(cfg.battery_entity)) {
    throw new Error("Select demo vacuum and battery entities for this example.");
  }
  el.dataset.demo = "";
  const actions = new Map([["start", "cleaning"], ["pause", "paused"], ["return_to_base", "returning"]]);
  let timer;
  const publish = state => {
    const simulated = {
      connected: true, config: {time_zone:"UTC",unit_system:{temperature:"°C"}},
      locale: {language:"en"}, language:"en", localize:()=>"",
      states: {
        [cfg.entity]: {entity_id:cfg.entity, state, attributes:{friendly_name:"Robo vacuum",supported_features:8212}},
        [cfg.battery_entity]: {entity_id:cfg.battery_entity, state:"86",attributes:{device_class:"battery",unit_of_measurement:"%"}}
      },
      async callService(domain, service, data) {
        if (domain !== "vacuum" || data?.entity_id !== cfg.entity || !actions.has(service))
          throw new Error("Unsupported simulated action");
        clearTimeout(timer);
        const next = publish(actions.get(service));
        if (service === "return_to_base") timer = setTimeout(() => {
          if (el.isConnected && el.hass === next) publish("docked");
        }, 2500);
      }
    };
    el.hass = simulated;
    return simulated;
  };
  publish("docked");
}
