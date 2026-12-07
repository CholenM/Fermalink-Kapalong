#ifndef LOCAL_PORTAL_H
#define LOCAL_PORTAL_H

#include <Arduino.h>
#include "sensors.h"

void initLocalPortal();
void handleLocalPortal(const SensorReading& latestReading);

#endif // LOCAL_PORTAL_H
