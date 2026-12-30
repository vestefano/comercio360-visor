// Options of the report: period, vehicle and driver.

import { optionsHtml } from './panel.js';
import { periodsOf } from './periods.js';
import { buildReport, knownDrivers } from './report.js';
import { printReport } from './report-view.js';
import { knownDays, knownVehicles, state } from './state.js';

const byId = (id) => document.getElementById(id);

export class ReportForm {
  #ui = {
    form: byId('report'),
    kind: byId('report-kind'),
    period: byId('report-period'),
    vehicle: byId('report-vehicle'),
    driver: byId('report-driver'),
    map: byId('report-map'),
    make: byId('make-report'),
    empty: byId('report-empty'),
  };
  #periods = [];

  /** addresses() and streets() return promises with what the report needs from the map. */
  constructor({ addresses, streets, onError }) {
    this.#ui.kind.addEventListener('change', () => this.#showPeriods());
    this.#ui.form.addEventListener('change', () => (this.#ui.empty.textContent = ''));
    this.#ui.make.addEventListener('click', async () => {
      try {
        this.#print(await addresses(), this.#ui.map.checked ? await streets() : null);
      } catch {
        onError();
      }
    });
  }

  /** After loading files: new days, vehicles and drivers, keeping what was chosen. */
  update() {
    const { form, vehicle, driver } = this.#ui;
    form.hidden = !knownDays().length;
    refill(vehicle, 'Todos', knownVehicles());
    refill(driver, 'Todos', knownDrivers(state));
    this.#showPeriods();
  }

  /** Latest first; the chosen one stays if it still exists. */
  #showPeriods() {
    const { kind, period } = this.#ui;
    const chosen = period.value;
    this.#periods = periodsOf(kind.value, knownDays());
    period.replaceChildren(...this.#periods.map(({ first, shortLabel }) => new Option(shortLabel, first)));
    if (this.#periods.some(({ first }) => first === chosen)) period.value = chosen;
  }

  #print(addresses, streets) {
    const { period, vehicle, driver, empty } = this.#ui;
    const choice = {
      period: this.#periods.find(({ first }) => first === period.value),
      vehicle: vehicle.value,
      driver: driver.value,
    };
    const report = buildReport(choice, state, addresses);
    const isEmpty = !report.trips.length && !report.refuels.length;
    empty.textContent = isEmpty ? 'No hay recorridos ni combustible con esas opciones.' : '';
    if (!isEmpty) printReport(report, streets);
  }
}

function refill(select, all, names) {
  const chosen = select.value;
  select.innerHTML = optionsHtml(all, names.map((name) => [name, name]));
  select.value = names.includes(chosen) ? chosen : '';
}
