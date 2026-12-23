'use strict';

// Web API for the week overview on the app settings page

function robots(homey) {
  return homey.drivers.getDriver('dolphin').getDevices();
}

function findRobot(homey, id) {
  const device = robots(homey).find((d) => d.getData().id === id);
  if (!device) throw new Error('Robot not found');
  return device;
}

module.exports = {
  async getRobots({ homey }) {
    return robots(homey).map((device) => ({
      id: device.getData().id,
      name: device.getName(),
      ...device.getHomeyWeek(),
    }));
  },

  async putWeek({ homey, params, body }) {
    const device = findRobot(homey, params.id);
    if (body && typeof body.paused === 'boolean') await device.setHomeySchedulePaused(body.paused);
    const result = await device.saveHomeyWeek(body && body.week);
    return { id: params.id, name: device.getName(), ...result };
  },
};
