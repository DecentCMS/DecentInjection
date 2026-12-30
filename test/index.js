// Decent Injection (c) 2014-2026 Bertrand Le Roy, under MIT. See LICENSE.txt for licensing details.
import scope from '../index.mjs';
import {describe, it} from 'node:test';
import assert from 'node:assert';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

describe('scope', function() {
  it('adds methods', function() {
    const scoped = {};
    scope('', scoped, {});

    assert.ok(scoped.require);
    assert.ok(scoped.initialize);
    assert.ok(scoped.register);
    assert.ok(scoped.getServices);
    assert.ok(scoped.callService);
    assert.ok(scoped.lifecycle);
    assert.ok(scoped.makeSubScope);
  });

  it('returns the scoped object', function() {
    const theObject = {};
    const scoped = scope('', theObject, {});

    assert.equal(theObject, scoped);
  });

  it('retrieves service instances', function() {
    class ServiceClass {
      static transient = true;
    }

    const scoped = scope('', {}, {
      service: [ServiceClass]
    });

    const serviceInstance = scoped.require('service');

    assert.ok(serviceInstance instanceof ServiceClass);
  });

  it('retrieves a different instance every time require is called', function() {
    class ServiceClass {
      static transient = true;
    }

    const scoped = scope('', {}, {
      service: [ServiceClass]
    });

    const serviceInstance1 = scoped.require('service');
    const serviceInstance2 = scoped.require('service');

    assert.ok(serviceInstance1 instanceof ServiceClass);
    assert.ok(serviceInstance2 instanceof ServiceClass);
    assert.notEqual(serviceInstance1, serviceInstance2);
  });

  it('retrieves the same singleton instance every time require is called', function() {
    class ServiceClass {
      static scope = '';
    }

    const scoped = scope('', {}, {
      service: [ServiceClass]
    });

    const serviceInstance1 = scoped.require('service');
    const serviceInstance2 = scoped.require('service');

    assert.ok(serviceInstance1 instanceof ServiceClass);
    assert.equal(serviceInstance1, serviceInstance2);
  });

  it('retrieves different singleton instances from different scopes', function() {
    class ServiceClass {
      static scope = '';
    }

    const scoped1 = scope('', {}, {
      service: [ServiceClass]
    });
    const scoped2 = scope('', {}, {
      service: [ServiceClass]
    });

    const serviceInstance1 = scoped1.require('service');
    const serviceInstance2 = scoped2.require('service');

    assert.notEqual(serviceInstance1,serviceInstance2);
  });

  it('returns the last service from require', function() {
    class ServiceClass1 {
      static transient = true;
    }
    class ServiceClass2 {
      static transient = true;
    }

    const scoped = scope('', {}, {
      service: [ServiceClass1, ServiceClass2]
    });

    const serviceInstance = scoped.require('service');

    assert.ok(serviceInstance instanceof ServiceClass2);
  });

  it('returns all services from getServices', function() {
    class ServiceClass1 {
      static transient = true;
    }
    class ServiceClass2 {
      static transient = true;
    }

    const scoped = scope('', {}, {
      service: [ServiceClass1, ServiceClass2]
    });

    const serviceInstances = scoped.getServices('service');

    assert.equal(serviceInstances.length, 2);
    assert.ok(serviceInstances[0] instanceof ServiceClass1);
    assert.ok(serviceInstances[1] instanceof ServiceClass2);
  });

  it('returns new instances of services every time from getServices', function() {
    class ServiceClass1 {
      static transient = true;
    }
    class ServiceClass2 {
      static transient = true;
    }

    const scoped = scope('', {}, {
      service: [ServiceClass1, ServiceClass2]
    });

    const serviceInstances1 = scoped.getServices('service');
    const serviceInstances2 = scoped.getServices('service');

    assert.notEqual(serviceInstances1[0], serviceInstances2[0]);
    assert.notEqual(serviceInstances1[1], serviceInstances2[1]);
  });

  it('returns the same instances of singleton services every time from getServices', function() {
    class ServiceClass1 {
      static scope = '';
    }
    class ServiceClass2 {
      static scope = '';
    }

    const scoped = scope('', {}, {
      service: [ServiceClass1, ServiceClass2]
    });

    const serviceInstances1 = scoped.getServices('service');
    const serviceInstances2 = scoped.getServices('service');

    assert.ok(serviceInstances1[0] instanceof ServiceClass1);
    assert.equal(serviceInstances1[0], serviceInstances2[0]);
    assert.ok(serviceInstances1[1] instanceof ServiceClass2);
    assert.equal(serviceInstances1[1], serviceInstances2[1]);
  });

  it('returns singletons from the right scope', function() {
    class ServiceClass {
      constructor(scope) {
        this.scope = scope;
      }
      static init(scope) {
        initializedToScope = scope;
      }
      static scope = 'outer';
    }

    let initializedToScope = null;
    const outerScope = scope('outer', {}, {
      service: [ServiceClass]
    });
    outerScope.initialize();
    const innerScope = scope('inner', {}, {
      service: [ServiceClass]
    }, outerScope);
    innerScope.initialize();

    assert.equal(initializedToScope, outerScope);

    const serviceInstanceFromInner = innerScope.require('service');
    const serviceInstanceFromOuter = outerScope.require('service');

    assert.equal(serviceInstanceFromInner.scope, outerScope);
    assert.equal(serviceInstanceFromInner, serviceInstanceFromOuter);
  });

  it('returns static instances of static services', function() {
    class StaticService1 {
      constructor() { }
      static static = true;
    }
    const StaticService2 = {};

    const scoped = scope('', {}, {
      service: [StaticService1, StaticService2]
    });

    const instances = scoped.getServices('service');

    assert.equal(instances[0], StaticService1);
    assert.equal(instances[1], StaticService2);
  });

  it('passes itself as the first parameter of the constructor when building instances, and the options as the second', function() {
    class ServiceClass {
      constructor(scope, options) {
        this.scope = scope;
        this.options = options;
      }
      static transient = true;
    }

    class SingletonClass {
      constructor(scope, options) {
        this.scope = scope;
        this.options = options;
      }
      static scope = '';
    }

    const scoped = scope('', {}, {
      service: [ServiceClass],
      singleton: [SingletonClass],
      both: [ServiceClass, SingletonClass]
    });
    const options = {};

    let instance = scoped.require('service', options);
    assert.equal(instance.scope, scoped);
    assert.equal(instance.options, options);

    instance = scoped.require('singleton', options);
    assert.equal(instance.scope, scoped);
    assert.equal(instance.options, options);

    instance = scoped.getServices('both', options);
    assert.equal(instance[0].scope, scoped);
    assert.equal(instance[0].options, options);
    assert.equal(instance[1].scope, scoped);
    assert.equal(instance[1].options, options);
  });

  it('can pass dependencies as constructor parameters as described by `inject`', function() {
    class ServiceClass {
      constructor(singleton, otherService, scope, options) {
        this.scope = scope;
        this.singleton = singleton;
        this.other = otherService;
        this.options = options;
      }
      static inject = ['singleton', 'other-service', 'the-scope'];
      static scope = 'the-scope';
      static transient = true;
    }

    class SingletonClass {
      constructor(scope, options) {
        this.scope = scope;
        this.options = options;
      }
      static scope = 'the-scope';
    }

    class OtherService {
      static transient = true;
    }

    const scoped = scope('the-scope', {}, {
      service: [ServiceClass],
      singleton: [SingletonClass],
      'other-service': [OtherService]
    });
    const options = {};

    const instance1 = scoped.require('service', options);
    assert.equal(instance1.scope, scoped);
    assert.equal(instance1.options, options);
    assert.ok(instance1.singleton instanceof SingletonClass);
    assert.ok(instance1.other instanceof OtherService);

    const instance2 = scoped.require('service', options);
    assert.equal(instance2.singleton, instance1.singleton);
    assert.notEqual(instance2.other, instance1.other);
  });

  it('can pass dependencies as properties, as described by `injectProperties`', function() {
    const service = {
      injectProperties: {
        singleton: 'singleton',
        other: 'other-service',
        scope: 'the-scope'
      }
    };

    class SingletonClass {
      constructor(scope, options) {
        this.scope = scope;
        this.options = options;
      }
      static scope = 'the-scope';
    }

    function OtherService() {}
    OtherService.transient = true;

    const scoped = scope('the-scope', {}, {
      service: [service],
      singleton: [SingletonClass],
      'other-service': [OtherService]
    });

    const instance1 = scoped.require('service');
    assert.equal(instance1.scope, scoped);
    assert.ok(instance1.singleton instanceof SingletonClass);
    assert.ok(instance1.other instanceof OtherService);

    const instance2 = scoped.require('service');
    assert.equal(instance2, instance1);
  });

  it('registers services', function() {
    const scoped = scope('', {}, {});
    class ServiceClass {
      static transient = true;
    }

    scoped.register('service-class', ServiceClass);
    const instance = scoped.require('service-class');

    assert.ok(instance instanceof ServiceClass);
  });

  it('registers itself as a service', function() {
    const scoped = scope('the-scope', {}, {});
    const instance = scoped.require('the-scope');

    assert.equal(instance, scoped);
  });

  it('can create sub-scopes', function() {
    class SuperService {}
    class SubService {}

    const superScope = scope('super', {}, {
      'super-service': [SuperService]
    });
    const subScope = superScope.makeSubScope('sub', {});
    subScope.register('sub-service', SubService);

    assert.equal(superScope.require('super'), superScope);
    assert.ok(superScope.require('super-service') instanceof SuperService);
    assert.ok(!superScope.require('sub-service'));

    assert.equal(subScope.require('sub'), subScope);
    assert.equal(subScope.require('super'), superScope);
    assert.ok(subScope.require('super-service') instanceof SuperService);
    assert.ok(subScope.require('sub-service') instanceof SubService);
  });

  it('calls services', async function() {
    const results = [];
    class ServiceClass {
      constructor(scope) {
        this.scope = scope;
      }
      method(context) {
        results.push('service');
        results.push(context.one);
      }
      static transient = true;
    }

    class ServiceWithoutMethod {
      constructor(scope) {
        this.scope = scope;
      }
    }
    class SingletonClass {
      constructor(scope) {
        this.scope = scope;
      }
      method(context) {
        results.push('singleton');
        results.push(context.two);
      }
      static scope = '';
    }

    const scoped = scope('', {}, {
      service: [ServiceClass, ServiceWithoutMethod, SingletonClass]
    });

    await scoped.callService('service', 'method', {one: 'one', two: 'two'});

    assert.deepEqual(results, ['service', 'one', 'singleton', 'two']);
  });

  it('passes on non-existing services', async function() {
    const scoped = scope('', {}, {});

    await scoped.callService('service', 'method', {one: 'one', two: 'two'});
  });

  it('runs life cycles', async function() {
    const results = [];
    class ServiceClass {
      constructor(scope) {
        this.scope = scope;
      }
      method(context) {
        results.push('service');
        results.push(context.one);
      }
      static transient = true;
    }

    class SingletonClass {
      constructor(scope) {
        this.scope = scope;
      }
      async method(context) {
        await delay(0);
        results.push('singleton');
        results.push(context.two);
      }
      static scope = '';
    }

    const scoped = scope('', {}, {
      service: [ServiceClass, SingletonClass]
    });

    const lifecycle = scoped.lifecycle(
      'service', 'method',
      async context => {
        await delay(0);
        results.push('anonymous');
        results.push(context.three);
      },
      'service', 'method',
      context => {
        results.push('sync');
      }
    );

    await lifecycle({one: 'one', two: 'two', three: 'three'});
    
    assert.deepEqual(results, [
        'service', 'one', 'singleton', 'two',
        'anonymous', 'three',
        'service', 'one', 'singleton', 'two',
        'sync'
    ]);
  });

  it("passes on life cycles services that don't exist", async function() {
    const scoped = scope('', {}, {});

    const lifecycle = scoped.lifecycle(
      'service', 'method'
    );

    await lifecycle({one: 'one', two: 'two', three: 'three'});
  });
});