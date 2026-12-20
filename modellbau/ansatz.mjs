// Zuordnung der BodyParts3D-Strukturen zu den Material- und Farbregionen.
// Eine Nummer ist eine anatomische Vorlage, teils ein Kopf oder eine Gruppe.
// Eine Bezeichnung auf der Körperkarte fasst mehrere davon zusammen.
const teile={
  fuss:{
    waden:[1383,1384,1385,1386,1387,1388,1389,1390,1391,1393,1396,1398,1399,1400,1412,1413,1424,1445],
    schienbein:[1407]
  },
  wade:{
    waden:[1394,1397,1405,1409,1410,1414,1415,1429,1437,1440],
    schienbein:[1406,1408,1411,1439],beinbeuger:[1430]
  },
  schenkel:{
    beinbeuger:[1395,1435,1436,1444],adduktoren:[1401,1402,1403,1404,1421,1427],
    quadrizeps:[1433,1441,1442,1443],abduktoren:[1423,1434,1438]
  },
  becken:{
    gesaess:[1418,1428,1432],abduktoren:[1416,1417,1419,1420,1425,1426],
    bauch_seite:[1422,1431,1453,1457,1449,1458]
  },
  rumpf:{
    bauch_seite:[1452,9004,9005,9006],saegemuskel:[1459,1461,1462,1463],
    latissimus:[9001],bauch:[9002],atmung:[9003],
    rueckenstrecker:[1522,1525,1527,1528,1535,1540,1541,1542,1544,1550,1551],
    trapez:[1520,1521,1554],rotatoren:[1536,1537]
  },
  brust:{brust:[1446,1447,1456,1464],schulter_vorn:[1460]},
  hals:{hals:[1524,1526,1532,1533,1534,1538,1539,1545,1546,1549,1552,1553,1555,1557,1559,1560,1561,1562,
    1563,1564,1565,1566,1567,1568,1569,1570,1571,1572,1573,1574,1575,1576,1577,1578,1558,1600,1601]},
  blatt:{rotatoren:[1500,1504,1506,1507,1508]},
  kappe:{schulter_vorn:[1468],schulter_mitte:[1467],schulter_hinten:[1513]},
  oberarm:{bizeps:[1478,1512],trizeps:[1477,1479,1480,1485],brachialis:[1486,1488]},
  unterarm:{
    unterarmbeuger:[1473,1474,1475,1496,1497,1498,1499,1502,1503,1516,1518],
    oberarmspeiche:[1487],unterarmstrecker:[1472,1484,1489,1490,1491,1492,1493,1494,1495,1505,1517]
  },
  hand:{
    unterarmbeuger:[1466,1470,1471,1481,1482,1483,1501,1510,1511,1514,1515],
    unterarmstrecker:[1509]
  }
}

export const lageplan=new Map()
for(const [gebiet,gruppen] of Object.entries(teile))for(const [gruppe,liste] of Object.entries(gruppen)){
  for(const id of liste)lageplan.set(id,{gebiet,gruppe})
}

// Anatomische Auswahl und regionales Verformungsfeld sind unabhängig.
// So bleibt z. B. der Rautenmuskel beim Markieren der Rotatorenmanschette
// und die kurze Fußmuskulatur beim Markieren der Wade in der Grundfarbe.
const auswahl={
  hals:[1524,1526,1532,1533,1534,1538,1539,1545,1546,1549,1552,1553,1555,1557,1559,1560,1561,
    1562,1563,1564,1565,1566,1567,1568,1569,1570,1571,1572,1573,1574,1575,1576,1577,1578,1558,1600,1601],
  trapez:[1520,1521,1554],schulter_vorn:[1468],schulter_mitte:[1467],schulter_hinten:[1513],
  brust:[1446,1447,1456,1464],bizeps:[1478,1512],brachialis:[1486],trizeps:[1477,1479,1480],
  unterarmbeuger:[1473,1475,1496,1497,1498,1499,1502,1518],
  unterarmstrecker:[1472,1489,1490,1491,1492,1493,1494,1495,1517],oberarmspeiche:[1487],
  saegemuskel:[1459],latissimus:[9001],rotatoren:[1500,1504,1506,1508],
  rueckenstrecker:[1527,1528,1535,1544],bauch:[9002],bauch_seite:[1452,9004,9005,9006],
  gesaess:[1418],abduktoren:[1419,1420,1438],adduktoren:[1401,1402,1403,1404,1421,1427],
  quadrizeps:[1433,1441,1442,1443],beinbeuger:[1395,1435,1436,1444],
  waden:[1394,1397,1429,1437],schienbein:[1439]
}
for(const [gruppe,liste] of Object.entries(auswahl)){
  for(const id of liste)lageplan.get(id).auswahl=gruppe
}
