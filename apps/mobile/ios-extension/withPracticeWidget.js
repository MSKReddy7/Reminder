const { withXcodeProject } = require("expo/config-plugins");
module.exports = (config) =>
  withXcodeProject(config, (config) => {
    const project = config.modResults;
    const name = "PracticeWidget";
    if (
      Object.values(project.pbxNativeTargetSection()).some(
        (target) => target?.name?.replaceAll('"', "") === name,
      )
    )
      return config;
    const target = project.addTarget(
      name,
      "app_extension",
      name,
      config.ios.bundleIdentifier + ".practice",
    );
    const objects = project.hash.project.objects;
    const configs =
      objects.XCConfigurationList[
        target.pbxNativeTarget.buildConfigurationList
      ];
    for (const ref of configs.buildConfigurations) {
      Object.assign(objects.XCBuildConfiguration[ref.value].buildSettings, {
        INFOPLIST_FILE: '"../ios-extension/Info.plist"',
        IPHONEOS_DEPLOYMENT_TARGET: "16.4",
        SWIFT_VERSION: "5.0",
        APPLICATION_EXTENSION_API_ONLY: "YES",
        TARGETED_DEVICE_FAMILY: '"1,2"',
        CURRENT_PROJECT_VERSION: config.ios.buildNumber || "1",
        MARKETING_VERSION: config.version,
        CODE_SIGN_STYLE: "Automatic",
      });
    }
    const { buildPhase } = project.addBuildPhase(
      [
        "../ios-extension/PracticeWidget.swift",
        "../modules/remainder/ios/Practice.swift",
      ],
      "PBXSourcesBuildPhase",
      "Sources",
      target.uuid,
    );
    const group =
      project.pbxGroupByName(name) ||
      project.getPBXGroupByKey(
        project.getFirstProject().firstProject.mainGroup,
      );
    for (const file of buildPhase.files) {
      const ref = objects.PBXBuildFile[file.value].fileRef;
      delete objects.PBXFileReference[ref].explicitFileType;
      group.children.push({
        value: ref,
        comment: objects.PBXFileReference[ref].name,
      });
    }
    project.addBuildPhase(
      [],
      "PBXFrameworksBuildPhase",
      "Frameworks",
      target.uuid,
    );
    project.addBuildPhase(
      [],
      "PBXResourcesBuildPhase",
      "Resources",
      target.uuid,
    );
    return config;
  });
