'use strict';
// Double de Chart.js et de chartjs-plugin-datalabels (ADR-0005) : Chart.js n'est jamais chargé dans les
// tests. Le double enregistre chaque graphique créé (élément canvas, configuration), ses mises à jour, sa
// destruction et l'état de visibilité de ses séries et de ses parts ; il permet de déclencher les rappels
// de clic sur une barre et de clic sur une entrée de légende.

function creerDoubleChart() {
  const instances = [];
  const enregistres = [];

  class Chart {
    constructor(cible, config) {
      // Chart.js accepte un canvas ou son contexte 2D ({ canvas }).
      this.canvas = cible && cible.canvas ? cible.canvas : cible;
      this.config = config || {};
      this.type = this.config.type;
      this.data = this.config.data || { labels: [], datasets: [] };
      this.options = this.config.options || {};
      this.detruit = false;
      this.misesAJour = 0;
      this._seriesMasquees = new Set();
      this._partsMasquees = new Set();
      instances.push(this);
    }
    update() {
      this.misesAJour += 1;
    }
    destroy() {
      this.detruit = true;
    }
    resize() {}
    hide(rang) {
      this._seriesMasquees.add(rang);
    }
    show(rang) {
      this._seriesMasquees.delete(rang);
    }
    isDatasetVisible(rang) {
      return !this._seriesMasquees.has(rang);
    }
    setDatasetVisibility(rang, visible) {
      if (visible) this._seriesMasquees.delete(rang);
      else this._seriesMasquees.add(rang);
    }
    toggleDataVisibility(rang) {
      if (this._partsMasquees.has(rang)) this._partsMasquees.delete(rang);
      else this._partsMasquees.add(rang);
    }
    getDataVisibility(rang) {
      return !this._partsMasquees.has(rang);
    }
    getElementsAtEventForMode() {
      return [];
    }
  }
  Chart.register = (...extensions) => enregistres.push(...extensions);
  Chart.unregister = () => {};
  Chart.defaults = {
    color: '',
    font: {},
    plugins: { legend: { labels: {} }, tooltip: {}, datalabels: {} },
    scale: { grid: {}, ticks: {} },
    scales: {},
    elements: { arc: {}, bar: {}, line: {}, point: {} },
    datasets: { bar: {}, pie: {}, doughnut: {} },
  };
  Chart.getChart = (cible) => instances.find((i) => !i.detruit && (i.canvas === cible || i.canvas === (cible && cible.canvas))) || undefined;

  const ChartDataLabels = { id: 'datalabels' };

  /** Dernier graphique non détruit dont le canvas porte `data-graphique="<nom>"`. */
  function graphique(nom) {
    const vivants = instances.filter((i) => !i.detruit && i.canvas && i.canvas.getAttribute && i.canvas.getAttribute('data-graphique') === nom);
    return vivants[vivants.length - 1] || null;
  }

  /** Clic sur la barre de rang `index` : rappel `options.onClick(evenement, elements, chart)` de Chart.js. */
  function cliquerBarre(instance, index) {
    const rappel = instance.options && instance.options.onClick;
    if (typeof rappel !== 'function') throw new Error('le graphique n’a pas de rappel options.onClick');
    const elements = [{ index, datasetIndex: 0, element: {} }];
    rappel.call(instance, { type: 'click', native: { type: 'click' }, chart: instance }, elements, instance);
  }

  /**
   * Clic sur l'entrée de légende de rang `index` : rappel `options.plugins.legend.onClick` s'il est défini,
   * sinon comportement par défaut de Chart.js (masquer ou réafficher la série, ou la part d'un camembert).
   */
  function cliquerLegende(instance, index) {
    const legende = { chart: instance };
    const element = { datasetIndex: index, index, text: '', hidden: !estVisible(instance, index) };
    const rappel = instance.options && instance.options.plugins && instance.options.plugins.legend && instance.options.plugins.legend.onClick;
    if (typeof rappel === 'function') {
      rappel.call(legende, { type: 'click', native: { type: 'click' }, chart: instance }, element, legende);
      return;
    }
    if (estCamembert(instance)) instance.toggleDataVisibility(index);
    else instance.setDatasetVisibility(index, !instance.isDatasetVisible(index));
    instance.update();
  }

  function estCamembert(instance) {
    return instance.type === 'pie' || instance.type === 'doughnut';
  }

  /** Visibilité de l'élément de légende `index` : part d'un camembert, série d'un graphique en barres. */
  function estVisible(instance, index) {
    return estCamembert(instance) ? instance.getDataVisibility(index) : instance.isDatasetVisible(index);
  }

  return { Chart, ChartDataLabels, instances, enregistres, graphique, cliquerBarre, cliquerLegende, estVisible };
}

module.exports = { creerDoubleChart };
