'use strict';

const Homey = require('homey');

class DolphinApp extends Homey.App {
  async onInit() {
    this.log('Dolphin Pool Robot app started');
  }
}

module.exports = DolphinApp;
