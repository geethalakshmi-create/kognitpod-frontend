export class PendantPairingService {
  constructor({ bluetooth = globalThis.navigator?.bluetooth ?? null, serviceUuid = null } = {}) {
    this.bluetooth = bluetooth;
    this.serviceUuid = serviceUuid;
  }

  getInitialState() {
    return {
      deviceName: null,
      batteryPercentage: null,
      connectionStatus: "Not connected",
      connected: false
    };
  }

  async connect() {
    if (!this.bluetooth) {
      throw new Error("Bluetooth is not supported in this browser.");
    }

    if (!this.serviceUuid) {
      throw new Error("Pendant Bluetooth integration is not configured yet.");
    }

    let device;

    try {
      device = await this.bluetooth.requestDevice({
        filters: [{ services: [this.serviceUuid] }]
      });
    } catch (error) {
      if (error.name === "NotAllowedError") {
        throw new Error("Bluetooth permission was denied or pairing was canceled.");
      }
      throw error;
    }

    const server = await device.gatt?.connect();
    if (!server?.connected) {
      throw new Error("A connection to the pendant could not be confirmed.");
    }

    return {
      deviceName: device.name || null,
      batteryPercentage: null,
      connectionStatus: "Connected",
      connected: true
    };
  }
}
