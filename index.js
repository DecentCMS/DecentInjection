// Decent Injection (c) 2014-2026 Bertrand Le Roy, under MIT. See LICENSE.txt for licensing details.

/**
 * @description
 * Constructs an instance of the class passed in.
 * If the class is static, the same object is always returned.
 * Otherwise, a new instance is created on each call.
 * Don't call this directly, it should only be internally used by scope methods.
 * @param {object} scope The scope.
 * @param {Function} ServiceClass The class to instantiate. This constructor must always take a scope as its first argument. It can also take an optional 'options' argument, unless it's a shell singleton.
 * @param {object} [options] Options to pass into the service's constructor.
 * @returns {object} An instance of the service, or null if it wasn't found.
 */
function construct(scope, ServiceClass, options) {
  if (!ServiceClass) return null;
  let instance = null;
  if (typeof ServiceClass === 'function' && !ServiceClass.static) {
    if (ServiceClass.inject) {
      const constructorArguments = ServiceClass.inject
        .map(dependency => scope.require(dependency));
      if (options) constructorArguments.push(options);
      const BoundConstructor = () => new ServiceClass(...constructorArguments);
      instance = BoundConstructor();
    }
    else {
      instance = new ServiceClass(scope, options);
    }
  }
  else {
    instance = ServiceClass;
  }
  if (ServiceClass.injectProperties) {
    Object.getOwnPropertyNames(ServiceClass.injectProperties)
      .forEach(function injectProperty(propertyName) {
        instance[propertyName] =
          scope.require(ServiceClass.injectProperties[propertyName]);
      });
  }
  return instance;
}

/**
 * @description
 * Gets the instance for a singleton service.
 * This should not be called, except by scope methods.
 * @param {object} scope The scoped object.
 * @param {string} service The service name.
 * @param {number} index The index at which the service is to be cached.
 * @param {object} [options] The options to pass into the service constructor.
 * @returns {object} The singleton instance.
 */
function getSingleton(scope, service, index, options) {
  const serviceClasses = scope.services[service];
  // Get or build the instance cache
  let instances = scope.instances[service];
  if (!instances) {
    instances = scope.instances[service] = new Array(serviceClasses.length);
  }
  // Try to get the instance from the cache
  let instance = instances[index];
  if (instance) return instance;
  // if scope is not current, walk parent scopes to find the current one
  const serviceClass = serviceClasses[index];
  let currentScope = scope;
  if (serviceClass.scope) {
    while (currentScope && (currentScope.scopeName !== serviceClass.scope)) {
      currentScope = currentScope.parentScope;
    }
    // Note: currentScope might be null at this point, which will make the object
    // scope-less. Not necessarily a problem, but probably not very useful.
    if (currentScope && scope != currentScope) {
      const currentScopeServiceClasses = currentScope.services[service];
      const currentScopeIndex = currentScopeServiceClasses.indexOf(serviceClass);
      if (currentScopeIndex !== -1) {
        let currentScopeInstances = currentScope.instances[service];
        if (!currentScopeInstances) {
          currentScopeInstances = currentScope.instances[service] =
            new Array(currentScopeServiceClasses.length);
        }
        instance = currentScopeInstances[currentScopeIndex];
        if (instance) {
          return instances[index] = instance;
        }
        return currentScopeInstances[currentScopeIndex]
          = instances[index]
          = construct(currentScope, serviceClass, options);
      }
    }
    // At this point, if the scope is not currentScope, it's an error case:
    // the service's scope is incompatible with the scope chain or the available
    // services on the scopes.
    if (scope.scopeName !== serviceClass.scope) {
      throw new Error(`Couldn't find an instance of ${service} on scope ${serviceClass.scope}.`);
    }
  }
  return instances[index] = construct(scope, serviceClass, options);
}

/**
 * @description
 * Initializes a service by calling its init method, and wiring up
 * its static events.
 * @param {object} scope The scope.
 * @param {Function} ServiceClass The service class to initialize.
 */
function initializeService(scope, ServiceClass) {
  if (!ServiceClass) return;
  if (ServiceClass.init) {
    ServiceClass.init(scope);
  }
  // Wire up declared static event handlers
  if (ServiceClass.on) {
    Object.keys(ServiceClass.on).forEach(function forEachEvent(eventName) {
      scope.on(eventName, function handleEvent(payload) {
        ServiceClass.on[eventName](scope, payload);
      })
    });
  }
}

/**
 * @description
 * Initialize services for this scope. This is called automatically if the scope was built
 * with a set of services. Otherwise, it must be called manually.
 * @returns {object} The scope.
 */
function scope$initialize() {
  if (this.services) {
    // Initialize all services except those that are scoped to some other scope
    for (const serviceName in this.services) {
      const serviceClasses = this.services[serviceName];
      if (!serviceClasses) continue;
      for (const ServiceClass of serviceClasses) {
        if (!ServiceClass.scope || ServiceClass.scope === this.scopeName) {
          initializeService(this, ServiceClass);
        }
      }
    }
    this._scopeInitialized = true;
  }
  return this;
}

/**
 * @description
 * Registers a service into the scope's registry, making it available for require and
 * getServices. This will initialize the service if the scope is already initialized.
 * @param {string} name The service name implemented by ServiceClass.
 * @param {Function} ServiceClass The service constructor, or the static service object to register.
 * @returns {object} The scope.
 */
function scope$register(name, ServiceClass) {
  if (!this.services[name]) {
    this.services[name] = [ServiceClass];
  }
  else {
    this.services[name].push(ServiceClass);
  }
  if (this._scopeInitialized) {
    // Scope has already initialized its services, so any new one that gets added
    // must also be initialized.
    if (!ServiceClass.hasOwnProperty('scope')
      || ServiceClass.scope === this.scopeName) {
      initializeService(this, ServiceClass);
    }
  }
  return this;
}

/**
 * @description
 * Returns an instance of a service implementing the named contract passed as a parameter.
 * If more than one service exists for that contract, one instance that
 * has dependencies on any other service for that contract is returned. Do not
 * count on any particular service being returned if that is the case among the ones
 * that have the most dependencies.
 * A new instance is returned every time the function is called, unless the service
 * is static, or if it is a scope singleton.
 *
 * @param {String} service  The name of the contract for which a service instance is required.
 * @param {object} [options] Options to pass into the service's constructor.
 * @returns {object} An instance of the service, or null if it wasn't found.
 */
function scope$require(service, options) {
  const services = this.services[service];
  const ServiceClass = services && services.length > 0 ?
    services[services.length - 1] : null;
  if (!ServiceClass) return null;
  if (!ServiceClass.transient) {
    return getSingleton(this, service, services.length - 1, options);
  }
  return construct(this, ServiceClass, options);
}

/**
 * @description
 * Returns a list of service instances that are implementing the named contract passed as a parameter.
 * The services are returned in order of dependency: if service A has a dependency
 * on service B, B is guaranteed to appear earlier in the list.
 * New instances are returned every time the function is called.
 *
 * @param {String} service The name of the contract for which service instances are required.
 * @param {object} [options] Options to pass into the services' constructors.
 * @returns {Array} An array of instances of the service.
 */
function scope$getServices(service, options) {
  const self = this;
  if (!(service in self.services)) return [];
  return self.services[service].map(
    function getServiceInstance(ServiceClass, index) {
      if (!ServiceClass.transient) {
        return getSingleton(self, service, index, options);
      }
      return construct(self, ServiceClass, options);
    }
  );
}

/**
 * @async
 * @description
 * Calls a method on each registered service of the specified name,
 * asynchronously.
 * @param {string} service The name of the service.
 * @param {string} method The name of the method.
 * @param {object} [options] The parameter to pass to the method.
 * @returns {object} The scope.
 */
async function scope$callService(service, method, options) {
  const services = this.getServices(service);
  await Promise.all(services
    .filter(service => service[method])
    .map(service => service[method](options))
  );
  return this;
}

/**
 * @description
 * Creates a lifecycle function that calls into all the
 * service methods specified in an alternated list of
 * service names, and method names as parameters.
 * It is possible to replace service/method pairs with
 * a function(options, done) that will be called as part
 * of the lifecycle execution.
 *
 * For example:
 *
 *   scope.lifecycle(
 *     'service1', 'methodA',
 *     'service2', 'methodB',
 *     function(options, done) {...},
 *     'service3', 'methodC'
 *   )
 *
 * returns an async function that will call methodA on all instances
 * of service1, then methodB on all instances of service2,
 * then the function, then methodC on all instances of service3.
 *
 * @param {string} service The service name.
 * @param {string} method The method name.
 * @returns {Function} An async function that takes an options object that gets passed to all steps in the lifecycle.
 */
function scope$lifecycle(service, method) {
  const methodArray = [];
  for (let i = 0; i < arguments.length; i++) {
    const serviceName = arguments[i];
    if (typeof(serviceName) === 'function') {
      methodArray.push(serviceName);
      continue;
    }
    const services = this.getServices(serviceName);
    if (!services || services.length == 0) continue;
    methodArray.push(services.map(service => service[arguments[++i]].bind(service)));
  }
  return async function lifecycle(options) {
    await Promise.all(methodArray.map(method => Promise.try(method, options)));
    return this;
  };
}

/**
 * @description
 * Transforms an object into a sub-scope of this scope.
 * @param {string} name The name of the scope.
 * @param {object} subScope The object that must be made a scope.
 * @returns {object} The newly scoped object.
 */
function scope$makeSubScope(name, subScope) {
  scope(name, subScope, this.services, this);
  return subScope;
}

/**
 * @description
 * Transforms an object into a scope. The role of a scope is to manage the lifecycle
 * of required services. This mixin adds initialize, register, require, getServices,
 * callService, and lifecycle methods that can be used to get service instances
 * that are scoped to the object, live and die with it.
 * @mixin
 * @param {string} name The name of the scope.
 * @param {object} objectToScope The object that must be made a scope.
 * @param {object} services A map of the services to be made available from require.
 * @param {object} [parentScope] An optional parent scope that may have valid instances of services to hand down.
 */
function scope(name, objectToScope, services, parentScope) {
  // Leave the object alone if it's already been scoped.
  if (objectToScope.scopeName) return objectToScope;

  if (services) {
    // Shallow copy services so that the service collection is per scope.
    const servicesCopy = objectToScope.services = {};
    Object.getOwnPropertyNames(services).forEach(function copyService(serviceName) {
      servicesCopy[serviceName] = services[serviceName];
    });
  }
  // Register the scope itself as a service:
  objectToScope.services[name] = [objectToScope];
  objectToScope.scopeName = name;
  objectToScope.parentScope = parentScope;

  objectToScope.initialize = scope$initialize;
  objectToScope.register = scope$register;
  objectToScope.require = scope$require;
  objectToScope.getServices = scope$getServices;
  objectToScope.callService = scope$callService;
  objectToScope.lifecycle = scope$lifecycle;
  objectToScope.makeSubScope = scope$makeSubScope;

  objectToScope.instances = {};
  if (services) {
    objectToScope.initialize();
  }

  return objectToScope;
}

export default scope;