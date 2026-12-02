import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';

/// État du réseau vu par l'appareil (remplaçable en test).
abstract interface class NetworkStatus {
  Future<bool> isOnline();
  Stream<bool> get changes;
}

bool _online(List<ConnectivityResult> r) => r.any((c) => c != ConnectivityResult.none);

class SystemNetworkStatus implements NetworkStatus {
  SystemNetworkStatus() : _connectivity = Connectivity();

  final Connectivity _connectivity;

  @override
  Future<bool> isOnline() async {
    try {
      return _online(await _connectivity.checkConnectivity());
    } on Object {
      return true;
    }
  }

  @override
  Stream<bool> get changes => _connectivity.onConnectivityChanged.map(_online).distinct();
}
